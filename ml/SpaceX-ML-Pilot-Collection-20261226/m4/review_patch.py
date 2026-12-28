from pathlib import Path
import re,hashlib
p=Path(__file__).resolve().parent
t=(p/"ANTI-RESPONSE.txt").read_text(encoding="utf-8-sig")
m=re.fullmatch(r"\s*"+chr(96)*3+r"html\s*\n(.*?)\n"+chr(96)*3+r"\s*",t,re.S)
assert m and m.group(1).count("<script>")==1 and m.group(1).count("</script>")==1
orig=m.group(1)+"\n"
(p/"anti_original.html").open("x",encoding="utf-8",newline="\n").write(orig)
s=orig
def once(old,new):
    global s
    assert s.count(old)==1, old[:80]
    s=s.replace(old,new,1)
# Raw and trusted canonical pins are independent and mandatory.
once('if (expectedRawMeta !== "" && !isValidSha256Hex(expectedRawMeta))','if (!isValidSha256Hex(expectedRawMeta))')
s=s.replace('expectedRawMeta !== "" && actualRawMeta !== expectedRawMeta','actualRawMeta !== expectedRawMeta')
once('input.slateBytes.length === 0','input.slateBytes.length === 0 || input.slateBytes.length > 8388608')
once('input.metadataBytes.length === 0','input.metadataBytes.length === 0 || input.metadataBytes.length > 8388608')
# Browser exact validator-compatible scalar IDs and stricter PII screens.
a=s.index('        var minLen = (opts')
b=s.index('        return true;',a)
s=s[:a]+'''        var minLen = 4;
        var maxLen = 64;
        if (typeof value !== "string" || value.length < minLen || value.length > maxLen ||
            !/^[A-Za-z0-9][A-Za-z0-9_-]{3,63}$/.test(value)) return false;
        if (/(?:^|[^0-9])[0-9]{9,15}(?:$|[^0-9])/.test(value) || /^(mssv|student|learner|sinh_vien|cccd|email|phone)[_-]/i.test(value)) return false;
'''+s[b:]
# Reject float/exponent/unsafe-int lexemes: canonical Python int and JS number must match.
once('var num = Number(raw);','if (!/^-?(0|[1-9][0-9]*)$/.test(raw)) fail("Only canonical integer JSON numbers allowed.");\n          var num = Number(raw);\n          if (!Number.isSafeInteger(num) || Object.is(num,-0)) fail("Unsafe integer.");')
# Panel still consumes flat rows, but only generated from verified nested originals.
helper=r'''
      function exactKeys(v, keys) {
        return isPlainObject(v) && Object.keys(v).length===keys.length &&
          keys.every(function(k){return Object.prototype.hasOwnProperty.call(v,k);});
      }
      function canonicalValue(v) {
        if (Array.isArray(v)) return "["+v.map(canonicalValue).join(",")+"]";
        if (isPlainObject(v)) return "{"+Object.keys(v).sort().map(function(k){return JSON.stringify(k)+":"+canonicalValue(v[k]);}).join(",")+"}";
        if (typeof v==="string" && !/^[\x20-\x7e]*$/.test(v)) throw Error("Non-ASCII canonical slate field");
        if (typeof v==="number" && !Number.isSafeInteger(v)) throw Error("Unsafe integer");
        return JSON.stringify(v);
      }
      function opaqueList(v, allowEmpty) {
        return Array.isArray(v) && (allowEmpty || v.length>0) && v.every(function(x){return isValidOpaqueId(x);}) && new Set(v).size===v.length;
      }
      function catalogCode(v){ return typeof v==="string" && /^[A-Za-z0-9][A-Za-z0-9._-]{3,63}$/.test(v) && !/(?:^|[^0-9])[0-9]{9,15}(?:$|[^0-9])/.test(v); }
      function validateNestedSlate(rows, pin) {
        function require(ok){if(!ok)throw Error("Frozen nested slate schema/constraints/splits invalid");}
        var actual=sha256Utf8(rows.map(function(r){return canonicalValue(r.value);}).join("\n")+"\n");
        require(actual===pin);
        var qids=new Set(), sids=new Set(), candidates=new Map(), families=new Map(), groups=new Map(), flat=[], qset=new Set(), cset=new Set(), splitMin=new Map(), splitMax=new Map();
        var catalog=null;
        rows.forEach(function(line){
          var q=line.value;
          require(exactKeys(q,["schema_version","slate_id","query_id","query_family_id","catalog_version","snapshot_utc","split","query_constraints","candidates"]));
          require(q.schema_version==="m4_qrel_pilot_slate_v1" && isValidOpaqueId(q.slate_id) && isValidOpaqueId(q.query_id) && isValidOpaqueId(q.query_family_id) && catalogCode(q.catalog_version));
          require(!qids.has(q.query_id)&&!sids.has(q.slate_id));
          qids.add(q.query_id);sids.add(q.slate_id);qset.add(q.query_id);
          if(catalog===null)catalog=q.catalog_version; require(catalog===q.catalog_version);
          require(["train","val","test"].includes(q.split) && isValidUtcIsoTimestamp(q.snapshot_utc));
          var d=Date.parse(q.snapshot_utc); require(d<=Date.now());
          if(families.has(q.query_family_id)) require(families.get(q.query_family_id)===q.split); families.set(q.query_family_id,q.split);
          splitMin.set(q.split,Math.min(splitMin.get(q.split)??d,d));splitMax.set(q.split,Math.max(splitMax.get(q.split)??d,d));
          var c=q.query_constraints;
          require(exactKeys(c,["max_budget_vnd","schedule_slots","allowed_branches","completed_prereq_codes"])&&Number.isSafeInteger(c.max_budget_vnd)&&c.max_budget_vnd>=0&&opaqueList(c.schedule_slots,false)&&opaqueList(c.allowed_branches,false)&&opaqueList(c.completed_prereq_codes,true));
          require(Array.isArray(q.candidates)&&q.candidates.length>=2);
          var seen=new Set();
          q.candidates.forEach(function(t){
             require(exactKeys(t,["candidate_id","course_group_id","catalog_version","eligibility"])&&isValidOpaqueId(t.candidate_id)&&isValidOpaqueId(t.course_group_id)&&t.catalog_version===catalog&&!seen.has(t.candidate_id));
             seen.add(t.candidate_id); cset.add(t.candidate_id);
             if(candidates.has(t.candidate_id))require(candidates.get(t.candidate_id)===t.course_group_id);candidates.set(t.candidate_id,t.course_group_id);
             if(groups.has(t.course_group_id))require(groups.get(t.course_group_id)===q.split);groups.set(t.course_group_id,q.split);
             var e=t.eligibility;
             require(exactKeys(e,["budget_ok","schedule_ok","branch_ok","prerequisites_ok","eligible","evidence"])&&["budget_ok","schedule_ok","branch_ok","prerequisites_ok","eligible"].every(function(k){return typeof e[k]==="boolean";}));
             var v=e.evidence;
             require(exactKeys(v,["course_fee_vnd","matched_schedule_slots","course_branch","missing_prereq_codes"])&&Number.isSafeInteger(v.course_fee_vnd)&&v.course_fee_vnd>=0&&opaqueList(v.matched_schedule_slots,true)&&isValidOpaqueId(v.course_branch)&&opaqueList(v.missing_prereq_codes,true));
             require(v.matched_schedule_slots.every(function(x){return c.schedule_slots.includes(x);})&&v.missing_prereq_codes.every(function(x){return !c.completed_prereq_codes.includes(x);}));
             var flags={budget_ok:v.course_fee_vnd<=c.max_budget_vnd,schedule_ok:v.matched_schedule_slots.length>0,branch_ok:c.allowed_branches.includes(v.course_branch),prerequisites_ok:v.missing_prereq_codes.length===0};
             require(Object.keys(flags).every(function(k){return flags[k]===e[k];})&&Object.values(flags).every(Boolean)===e.eligible);
             var failed=Object.keys(flags).filter(function(k){return !flags[k];});
             flat.push({lineNumber:line.lineNumber,value:{query_id:q.query_id,candidate_id:t.candidate_id,catalog_version:catalog,eligible:e.eligible,ineligibility_reason:failed.length?failed.join(", "):null}});
          });
        });
        var last=null;
        ["train","val","test"].forEach(function(k){if(splitMin.has(k)){if(last!==null)require(last<splitMin.get(k));last=splitMax.get(k);}});
        return {rows:flat,qset:qset,cset:cset,catalog:catalog};
      }
'''
once('      function validateAndBuildSession(input) {',helper+'\n      function validateAndBuildSession(input) {')
once('        // Validate required sanitized task descriptions & factual course fields','''        // Strict companion metadata; independently pinned, no flexible or unknown fields.
        try {
          var nested=validateNestedSlate(slateRows,trustedCanonical);
          if (!exactKeys(metadataObj,["schema_version","catalog_version","slate_sha256","queries","courses"]) ||
              metadataObj.schema_version!=="m4_review_metadata_v1" || metadataObj.slate_sha256!==trustedCanonical ||
              metadataObj.catalog_version!==nested.catalog || !Array.isArray(metadataObj.queries) || !Array.isArray(metadataObj.courses) ||
              queriesNorm.order.length!==nested.qset.size || coursesNorm.order.length!==nested.cset.size ||
              !queriesNorm.order.every(function(k){return nested.qset.has(k)&&exactKeys(queriesNorm.map[k],["query_id","sanitized_task_description"]);}) ||
              !coursesNorm.order.every(function(k){return nested.cset.has(k)&&exactKeys(coursesNorm.map[k],["candidate_id","title","summary"])&&typeof coursesNorm.map[k].summary==="string"&&coursesNorm.map[k].summary.trim()!=="";}))
            throw Error("Metadata schema/IDs do not bind to exact slate.");
          slateRows=nested.rows;
        } catch (ex) { return {ok:false,errors:["Frozen slate canonical digest, schema, eligibility or metadata validation failed."]}; }
        // Validate required sanitized task descriptions & factual course fields''')
once('judgment: entry.judgment,','judgment: entry.judgment==="uncertain"?"uncertain":Number(entry.judgment),')
# Remove obsolete self-tests for flat input; independent browser tests are in separate receipt.
a=s.index('      function runSelfTests() {')
b=s.index('      /* =====================================================================',a)
s=s[:a]+'''      function runSelfTests() {
        return [{name:"SHA-256 abc",passed:sha256Utf8("abc")==="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",detail:"SHA-256"}];
      }

'''+s[b:]
s=s.replace('placeholder="Dữ liệu','placeholder="Dữ liệu') # no-op
# Clear previous draft on close, remove clipboard option and disable unused action.
once('          byId("input-slate-file").value = "";' if '          byId("input-slate-file").value = "";' in s else '        byId("input-slate-file").value = "";','        byId("export-preview-text").value = "";\n        byId("input-slate-file").value = "";')
once('byId("btn-copy-jsonl").addEventListener("click", handleCopyPreview);','byId("btn-copy-jsonl").hidden = true;')
# Avoid even unintentional misleading optional metadata wording.
s=s.replace('Để trống nếu không ghim; nếu nhập phải khớp 100%','Bắt buộc: SHA-256 raw metadata do người quản lý khóa trước.')
s=s.replace('SHA-256 byte thô tùy chọn','SHA-256 byte thô bắt buộc')
s=s.replace('mã băm SHA-256 byte thô tùy chọn','mã băm SHA-256 byte thô bắt buộc')
(p/"reviewed.html").open("x",encoding="utf-8",newline="\n").write(s)
print("original_sha",hashlib.sha256(orig.encode()).hexdigest())
print("reviewed_sha",hashlib.sha256(s.encode()).hexdigest())
