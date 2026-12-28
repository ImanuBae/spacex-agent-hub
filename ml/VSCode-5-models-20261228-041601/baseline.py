"""So sánh kết quả vừa chạy với các mốc đối chứng của dự án."""
import json
from pathlib import Path


def compare(folder):
    def read(name):
        return json.loads((folder / name).read_text(encoding='utf8'))

    old = read('unseen-old-result.json')['metrics']
    new = read('unseen-models-result.json')['metrics']
    skill = read('models/m2/manifest.json')['metrics']
    duration = read('models/m3a/manifest.json')['metrics']
    reminder = read('completion-policy.json')
    original = read('result-blind24.json')
    expanded = read('result-blind24-expanded.json')
    assert old['count'] == new['count'] == 44
    assert len(original['outputs']) == len(expanded['outputs']) == 24
    assert read('parity-result.json')['counts'][1] == duration['heldLessons'] * 50

    # M4 dùng cùng 24 truy vấn. Tách hiệu quả mở rộng tìm kiếm khỏi xếp hạng.
    sql, _, ranked = original['results']
    wider, _, reranked = expanded['results']
    rows = [
        ('M1   Ý định', 'Macro F1 ↑', 'M1 cũ', old['macroF1'], new['macroF1']),
        ('M1   Thông tin', 'Slot F1 ↑', 'M1 cũ', old['slotF1'], new['slotF1']),
        ('M2   Trả lời đúng', 'Brier ↓', 'Tỷ lệ đúng TB', skill['meanBrier'], skill['brier']),
        ('M3A  Thời gian học', 'MAE phút ↓', 'Độ dài video', duration['simVideoMaeMinutes'], duration['simMaeMinutes']),
        ('M3B  Giờ nhắc', 'Δ reward DR ↑', 'M3B cũ', reminder['old']['dr']['reward'][0], reminder['models']['dr']['reward'][0]),
        ('M4   Tập gốc', 'NDCG@3 ↑', 'SQL gốc', sql['ndcg3'], ranked['ndcg3']),
        ('M4   Tập mở rộng', 'NDCG@3 ↑', 'SQL mở rộng', wider['ndcg3'], reranked['ndcg3']),
    ]
    lines = ['DỮ LIỆU MÔ PHỎNG     Chỉ số           Đối chứng          Baseline     Model']
    for task, metric, ref, base, score in rows:
        lines.append(f'{task:<21}{metric:<17}{ref:<18}{base:10.4f}{score:10.4f}')
    lines.append(f"M2 AUC = {skill['auc']:.4f}  |  M3B đo mức tăng so với quy tắc nhắc lúc 20h.")
    lines.append('M4 dùng cùng 24 câu hỏi. So sánh từng hàng trên cùng tập ứng viên.')
    report = '\n'.join(lines)
    (folder / 'results.txt').write_text(report + '\n', encoding='utf8')
    print(report)


if __name__ == '__main__':
    compare(max(Path(__file__).resolve().parent.glob('run-*/quality')))
