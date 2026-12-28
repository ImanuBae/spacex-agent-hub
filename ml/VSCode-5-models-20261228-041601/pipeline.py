"""Chạy lại cả 5 model trong thư mục mới bằng lệnh python pipeline.py."""
from datetime import datetime
from pathlib import Path
from shutil import copyfile
from subprocess import run
from baseline import compare

HERE = Path(__file__).resolve().parent
ML = HERE.parent
TRAIN = ML / 'SpaceX-ML-Quality-20261226-2329'
RESEARCH = ML / 'SpaceX-ML-Research-20261226-2252'
FIT = ML / 'SpaceX-ML-M1-Fit-Expansion-20261225-2334'
PYTHON = RESEARCH / '.venv/Scripts/python.exe'
RUNTIME = ML.parent / '.worktrees/ml-quality-shadow-20261226'


def prepare(folder):
    research = folder.parent / RESEARCH.name
    (research / 'runs').mkdir(parents=True)
    (research / 'data').mkdir()
    (folder.parent / FIT.name).mkdir()
    (folder / 'tmp').mkdir()
    for name in ['common.py', 'policy.py', 'vietnamese.py', 'extension.py', 'protocol.md',
                 'm1-second.tsv', 'data/catalog-20261226.json']:
        copyfile(RESEARCH / name, research / name)
    fit = FIT / 'expanded_fit_utf8.jsonl'
    copyfile(fit, folder.parent / FIT.name / fit.name)
    for name in ['offers.json', 'meta.json', 'unseen.json', 'all-cases.json', 'slates.json']:
        copyfile(TRAIN / name, folder / name)
    for model in ['m1', 'm2', 'm3a', 'm3b', 'm4']:
        dest = folder / 'old' / model
        dest.mkdir(parents=True)
        for name in ['manifest.json', 'weights.json']:
            copyfile(TRAIN / 'old' / model / name, dest / name)
    return research


def main():
    folder = HERE / datetime.now().strftime('run-%Y%m%d-%H%M%S-%f') / 'quality'
    folder.mkdir(parents=True)
    research = prepare(folder)
    print('Dữ liệu mô phỏng  | ', folder.parent.name, flush=True)
    with (folder / 'run.log').open('w', encoding='utf8') as log:
        print('[1/4] policy.py     Huấn luyện M3B', flush=True)
        run([PYTHON, '-B', 'policy.py'], cwd=research, stdout=log, check=True)
        print('[2/4] train.py      Huấn luyện M1, M2, M3A, M4 và đóng gói M3B', flush=True)
        run([PYTHON, '-B', '-u', TRAIN / 'train.py'], cwd=folder, check=True)
        print('[3/4] Kiểm tra dự đoán và đối chiếu Python với Node.js', flush=True)
        run(['node', TRAIN / 'nlu.mjs', RUNTIME, 'dev', 'unseen'], cwd=folder, stdout=log, check=True)
        run(['node', TRAIN / 'verify.mjs', RUNTIME], cwd=folder, stdout=log, check=True)
        run([PYTHON, '-B', TRAIN / 'completion-policy.py'], cwd=folder, stdout=log, check=True)
    print('[4/4] So sánh với baseline', flush=True)
    compare(folder)


if __name__ == '__main__':
    main()
