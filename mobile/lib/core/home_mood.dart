/// The mascot on the Home screen: a face for the time of day, a different one each time the app is opened.
/// Same lists as packages/contracts (companion.ts) so every Kairo app greets you the same way.
enum KaiMood { waking, celebrating, love, working, laptop, focused, reading, listening, idle, sleeping }

enum DayPart { morning, afternoon, evening, night }

DayPart dayPart(int hour) => hour >= 5 && hour < 12 ? DayPart.morning : hour >= 12 && hour < 17 ? DayPart.afternoon : hour >= 17 && hour < 22 ? DayPart.evening : DayPart.night;

const Map<DayPart, List<(KaiMood, String)>> homeMoods = {
  DayPart.morning: [
    (KaiMood.waking, 'Good morning! A fresh start. What is first?'),
    (KaiMood.celebrating, 'Morning! Today is going to be a good one.'),
    (KaiMood.love, 'Good morning. I saved you a spot on the list.'),
  ],
  DayPart.afternoon: [
    (KaiMood.working, 'Afternoon. Keeping an eye on your tasks.'),
    (KaiMood.laptop, 'Busy afternoon? I am working right beside you.'),
    (KaiMood.focused, 'Good afternoon. Ready for a focus block?'),
    (KaiMood.reading, 'Afternoon. A little reading before the next thing?'),
  ],
  DayPart.evening: [
    (KaiMood.listening, 'Good evening. Winding down with some music.'),
    (KaiMood.reading, 'Evening. A good time to read and review the day.'),
    (KaiMood.idle, 'Good evening. Anything left for today?'),
    (KaiMood.love, 'Evening. You did well today.'),
  ],
  DayPart.night: [
    (KaiMood.sleeping, 'Late already. Rest well, the list will keep.'),
    (KaiMood.waking, 'Still up? Let us finish one thing, then sleep.'),
  ],
};

({DayPart part, KaiMood mood, String line}) homeMood(int hour, double seed) {
  final part = dayPart(hour);
  final list = homeMoods[part]!;
  final i = (seed.clamp(0.0, 0.9999) * list.length).floor();
  return (part: part, mood: list[i].$1, line: list[i].$2);
}
