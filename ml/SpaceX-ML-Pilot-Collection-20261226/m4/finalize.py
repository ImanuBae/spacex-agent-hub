from pathlib import Path
import re,hashlib
p=Path(__file__).resolve().parent
s=(p/"reviewed.html").read_text(encoding="utf-8")
s=s.replace("(3-64 ký tự <span class=\"mono\">A-Z a-z 0-9 . _ -</span>","(4-64 ký tự <span class=\"mono\">A-Z a-z 0-9 _ -</span>")
s=re.sub(r'(<label for="input-expected-raw-metadata-sha256">).*?(</label>)',r'\1Mã SHA-256 raw metadata (bắt buộc) *\2',s,count=1)
s=re.sub(r'(<input id="input-expected-raw-metadata-sha256"[^>]*>\s*<span class="hint">).*?(</span>)',r'\1Mã do người quản lý khóa trước, phải khớp chính xác.\2',s,count=1)
s=re.sub(r'(<input id="input-slate-file"[^>]*>\s*<span class="hint">).*?</span>\s*</div>',r'\1Mỗi dòng là một truy vấn nested theo schema m4_qrel_pilot_slate_v1 của validator hiện có; không dùng slate phẳng.</span>\n          </div>',s,count=1,flags=re.S)
s=re.sub(r'(<input id="input-metadata-file"[^>]*>\s*<span class="hint">).*?</span>\s*</div>',r'\1Metadata schema m4_review_metadata_v1, danh sách ID chính xác, mô tả đã làm sạch. Không kèm danh tính hay nhãn.</span>\n          </div>',s,count=1,flags=re.S)
s=re.sub(r'<details>\s*<summary>Quy chuẩn định dạng tệp đầu vào.*?</details>', '''<details><summary>Định dạng đầu vào đã kiểm tra</summary>
<p>Cung cấp đúng frozen slate JSONL chuẩn của validator m4_reviewed.py (nested, mỗi dòng một truy vấn có candidates). Ba pin độc lập do custodian khóa trước: canonical SHA-256, raw SHA-256 slate, raw SHA-256 metadata. Công cụ tính lại cả ba. Dữ liệu mẫu giả lập chỉ để kiểm thử.</p>
<pre class="schema-box">Metadata: {"schema_version":"m4_review_metadata_v1","catalog_version":"...","slate_sha256":"...","queries":[{"query_id":"...","sanitized_task_description":"..."}],"courses":[{"candidate_id":"...","title":"...","summary":"..."}]}</pre>
<p>Không có trường khác. Danh sách queries/courses phải khớp toàn bộ slate. Người quản lý cần xác minh nội dung, nguồn và quyền sử dụng, cấp mã reviewer riêng, gửi từng phiếu độc lập, và xác minh đầu ra qua validator hiện có. Không dùng nhãn giả lập để train.</p></details>''',s,count=1,flags=re.S)
# file size check before loading binary
needle='      function readFileAsUint8Array(file) {'
assert s.count(needle)==1
s=s.replace(needle,needle+'\n        if (file && file.size>8388608) return Promise.reject(new Error("Input exceeds 8 MiB."));')
# exact UTC/calendar validity and millisecond precision to prevent ambiguous comparisons in JS
needle='        return !Number.isNaN(Date.parse(str));'
assert s.count(needle)==1
s=s.replace(needle,'''        if (!/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?Z$/.test(str)) return false;
        var n = Date.parse(str); if(!Number.isFinite(n)) return false;
        var normalized = new Date(n).toISOString();
        return normalized.slice(0,19)===str.slice(0,19);'''.replace("\\\\","\\"))
(p/"reviewed_final.html").open("x",encoding="utf-8",newline="\n").write(s)
print(hashlib.sha256(s.encode()).hexdigest())
