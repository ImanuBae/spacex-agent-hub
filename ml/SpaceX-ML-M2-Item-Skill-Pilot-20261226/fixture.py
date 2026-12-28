import pathlib, pilot
p=pathlib.Path("selftest")
p.mkdir(exist_ok=False)
pilot.write(p/"a.json",pilot.fixture())
b=pilot.fixture("R-BBBBBB")
b["items"][0].update(decision="uncertain",skill=None,singleSkill=None,lessonAlignment=None)
pilot.write(p/"b.json", b)
