import fs from 'node:fs/promises';
import {Workbook, SpreadsheetFile, FileBlob} from '@oai/artifact-tool';
import assert from 'node:assert/strict';
const [q,out]=process.argv.slice(2);
const load=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const d=await load('view.json'), m=await load(q+'/unseen-models-result.json'), b=await load(q+'/result-blind24.json'), e=await load(q+'/result-blind24-expanded.json'), h=(await load(q+'/completion-policy.json')).models;
const [k,t]=await Promise.all(['m2','m3a'].map(async k=>(await load(q+'/models/'+k+'/manifest.json')).metrics));
const raw3=(await fs.readFile(out+'/Train/M3A.csv','utf8')).trim().split(/\r?\n/).slice(1);
d.M3A.rows=raw3.filter((_,i)=>i%50===0).map(line=>line.split(',').map((s,i)=>i===1?s:Number(s)));
assert.equal(d.M3A.rows.length,309);
const wb=Workbook.create({defaultFont:'Helvetica Neue'}),sum=wb.worksheets.add('Kết quả');
const font={name:'Helvetica Neue',size:10,color:'#16334A'},bold={...font,bold:true},fmt='0.0000',pct='0.00%';
const results=[
['M1','Phân loại ý định',m.metrics.count,'Macro-F1',m.metrics.macroF1,'11 loại ý định. Có 4 câu cho mỗi loại.'],
['M1','Trích xuất thông tin',m.metrics.g,'F1',m.metrics.slotF1,'Tìm đúng 12 trong 16 cụm có gán nhãn.'],
['M2','Dự báo đúng, sai',12000,'ROC-AUC',k.auc,'Dự đoán kết quả của câu hỏi tiếp theo.'],
['M2','Sai số xác suất',12000,'Brier',k.brier,'Mốc so sánh dùng xác suất trung bình là 0,2438.'],
['M3A','Thời gian học',14850,'MAE (phút)',t.simMaeMinutes,'297 bài kiểm thử. Chỉ dùng video thì sai số là 6,09 phút.'],
['M3B','Điểm thưởng',h.n,'Chênh lệch IPS',h.ips.reward[0],'So với giờ nhắc mặc định, giữ cùng nhịp học.'],
['M3B','Điểm thưởng',h.n,'Chênh lệch DR',h.dr.reward[0],'Ước lượng từ kết quả mô phỏng trong 7 ngày.'],
['M4','Xếp hạng',b.outputs.length,'NDCG@3',b.results[2].ndcg3,'SQL đạt cùng điểm khi dùng chung danh sách.'],
['M4','Xếp hạng',b.outputs.length,'MRR',b.results[2].mrr,'Khóa đích đứng đầu ở 19 trong 24 truy vấn.']];
const head={fill:'#D8EAF1',font:bold,verticalAlignment:'center',horizontalAlignment:'center',wrapText:true,rowHeight:27};
function width(s,arr){arr.forEach((w,i)=>s.getCell(0,i).format.columnWidth=w)}
sum.showGridLines=false;sum.tabColor='#15556C';
width(sum,[2,13,25,17,21,16,62]);
sum.getRange('B2:G23').format={font,verticalAlignment:'center',rowHeight:20};
sum.getRange('B2').values=[['SpaceX Agent Hub   /   Thực nghiệm ML ngày 26.12.2026']];
sum.getRange('B2:G2').format={font:{...bold,size:14},rowHeight:28,borders:{bottom:{style:'thin',color:'#77A7BA'}}};
sum.getRange('B3').values=[[sum.name]];
sum.getRange('B4').format.rowHeight=7;
sum.getRange('B5').values=[['Kết quả kiểm thử trên dữ liệu mô phỏng']];
sum.getRange('B6:G6').values=[['Mô hình','Tác vụ','Số mẫu','Chỉ số','Kết quả','Cách đọc']];
sum.getRange('B7:G15').values=results;
sum.getRange('B7:G15').format.wrapText=true;sum.getRange('B7:G15').format.rowHeight=26;
sum.getRange('D7:D15').setNumberFormat('#,##0');sum.getRange('F7:F8').setNumberFormat(pct);sum.getRange('F9:F15').setNumberFormat(fmt);sum.getRange('F11').setNumberFormat('0.00');sum.getRange('F7:F15').format.font=bold;
sum.getRange('B17').values=[['Dữ liệu huấn luyện tái tạo từ mã và hạt giống gốc. Thư mục Train chứa đủ các dòng.']];
sum.getRange('B18:G18').values=[['Mô hình','Tệp đầy đủ','Dòng CSV','Trang xem mẫu','Dòng mẫu','Mỗi dòng biểu diễn']];
const names=['M1','M2','M3A','M3B','M4'],notes=['Một câu tiếng Việt kèm ý định và các cụm có nhãn.','Một lịch sử trả lời kèm kết quả câu tiếp theo.','Một lần học có thời lượng mô phỏng.','Một phương án nhắc học và kết quả sau 7 ngày.','Một cặp truy vấn và khóa học trong 4.364 truy vấn.'];
sum.getRange('B19:G23').values=names.map((n,i)=>[n,n+'.csv',d[n].n,'Train '+n,d[n].rows.length,notes[i]]);
sum.getRange('D19:D23').setNumberFormat('#,##0');
for(const range of ['E7:E15','E19:E23','D7:D15','D19:D23','F7:F15','F19:F23'])sum.getRange(range).format.horizontalAlignment='center';
sum.getRange('B19:G23').format.rowHeight=26;
sum.getRange('G19:G23').format.wrapText=true;
for(const row of [5,17]){
sum.getRange('A'+row).values=[['x']];sum.getRange('A'+row).format.font={...font,color:'#B5C5CD'};
sum.getRange('B'+row+':G'+row).format={fill:'#16475F',font:{...bold,color:'#FFFFFF'},rowHeight:22,verticalAlignment:'center'};
sum.getRange('B'+(row+1)+':G'+(row+1)).format=head;
}
const sheets=[];
function list(name,headers,rows,widths,ht,formats={}){
  const idx=sheets.length+1,s=wb.worksheets.add(name),n=rows.length+1,cols=headers.length;
  assert(rows.every(row=>row.length===cols));
  const grid=s.getRangeByIndexes(0,0,n,cols);grid.values=[headers,...rows];
  grid.format={font,rowHeight:ht,wrapText:true,verticalAlignment:'center'};
  width(s,widths);
  const tab=s.tables.add(grid,true,'DataView'+idx);tab.style='TableStyleLight1';tab.showFilterButton=true;
  s.getRangeByIndexes(0,0,1,cols).format={...head,rowHeight:35};
  for(const [c,format] of Object.entries(formats)) s.getRange(c+'2:'+c+n).setNumberFormat(format);
  s.freezePanes.freezeRows(1);
  sheets.push({name,headers,rows,n,cols});
  return s
}
const detail=list('Kiểm thử M1',['Câu hỏi','Nhãn đúng','Dự đoán','So khớp','Độ tin cậy','Cụm chuẩn','Cụm dự đoán'],m.all.map(x=>[x.text,x.expected,x.predicted,x.predicted===x.expected?'Đúng':'Sai',x.confidence,x.goal.join(', '),x.slots.join(', ')]),[60,19,19,15,17,26,26],39,{E:pct});
detail.getRange('D2:D45').conditionalFormats.addCustom('=D2="Sai"',{fill:'#FEE2E2',font:{color:'#9D2424',bold:true}});
list('Kiểm thử M4',['Truy vấn','Mã đích','Hạng SQL','Hạng M4','SQL mở rộng','M4 mở rộng'],b.outputs.map((x,i)=>{let y=e.outputs[i];assert(x.query===y.query);return [x.query,x.target,x.ranks[0]||'Vắng',x.ranks[2]||'Vắng',y.ranks[0]||'Vắng',y.ranks[2]||'Vắng']}),[54,21,16,16,18,18],28);
list('Train M1',['Mẫu','Câu tư vấn','Ý định','Thông tin đã gán nhãn'],d.M1.rows.map(r=>r.slice(0,4)),[12,68,21,63],58);
list('Train M2',['Mẫu','Đúng cùng kỹ năng','Sai cùng kỹ năng','Đúng kỹ năng khác','Sai kỹ năng khác','Câu sau đúng (1) hoặc sai (0)'],d.M2.rows.map(r=>r.slice(0,6)),[13,22,22,22,22,25],20);
list('Train M3A',['Mẫu','Mã khóa','Dòng gốc','Thời gian học (giây)','Video (giây)','Số từ','Liên kết','Độ khó','Kỹ năng'],d.M3A.rows.map(r=>[r[0],r[1],r[2],r[3],r[5],r[7],r[8],r[9],r[10]]),[12,32,16,22,17,13,15,14,15],20,{D:'0.00'});
list('Train M3B',['Mẫu','Đổi số bài','Giờ nhắc','Tỷ lệ hoàn thành trước','Ngày hợp lệ','Số bài tồn','Giờ thường học','Hoàn thành sau 7 ngày','Ẩn nhắc sau 7 ngày'],d.M3B.rows.map(r=>[r[0],r[2],r[3],r[4],r[5],r[7],r[8],r[11],r[14]]),[12,15,15,20,16,15,16,20,20],20,{D:pct,H:pct,I:pct});
list('Train M4',['Nhóm','Truy vấn','Mã khóa','Mức liên quan (0 hoặc 3)','Điểm từ khóa','Khớp tiêu đề','Khớp kỹ năng','Khớp bí danh'],d.M4.rows.map(r=>[r[0],r[1],r[2],r[3],r[5],r[6],r[14],r[15]]),[13,47,33,20,15,15,16,16],38,{G:pct,H:pct});
wb.recalculate();
const target=out+'/Thuc-nghiem-ML.xlsx';
await (await SpreadsheetFile.exportXlsx(wb)).save(target);
const check=await SpreadsheetFile.importXlsx(await FileBlob.load(target));
assert.equal(check.worksheets.getItemAt(0).name,'Kết quả');
const main=check.worksheets.getItemAt(0).getRange('B7:G15').values;
for(const [i,row] of main.entries())assert(Math.abs(row[4]-results[i][4])<1e-10);
for(const [i,info] of sheets.entries()){
 const s=check.worksheets.getItemAt(i+1);
 assert.equal(s.name,info.name);assert.deepEqual(s.getRangeByIndexes(0,0,1,info.cols).values[0],info.headers);
 for(const j of [1,Math.floor(info.n/2),info.n-1]){
 let v=s.getRangeByIndexes(j,0,1,info.cols).values[0];v.forEach((a,k)=>{let b=info.rows[j-1][k];assert(a===b||(!a&&!b)||Math.abs(a-b)<1e-10)});
 }
 console.log(s.name,info.n-1);
}
for(const [i,info] of [{name:sum.name},...sheets].entries()){
 const range=i?'A1:'+String.fromCharCode(64+info.cols)+'5':'A1:G23';
 let png=await wb.render({sheetName:info.name,range,scale:0.9,format:'png'});
 await fs.writeFile('sheet'+i+'.png',new Uint8Array(await png.arrayBuffer()));
}
console.log('Verified',target);
