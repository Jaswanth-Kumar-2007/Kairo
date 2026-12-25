import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/store.dart';

const repoUrl = 'https://github.com/Jaswanth-Kumar-2007/Kairo';

class _Guide {
  const _Guide(this.title, this.icon, this.points);
  final String title;
  final IconData icon;
  final List<String> points;
}

const _guides = <_Guide>[
  _Guide('Home guide', Icons.home_outlined, [
    'The summary box lists what is due today, how your goals are pacing, and what happened yesterday (tasks done, focus minutes, deadlines missed, focus blocks stopped early). It is worked out on this phone from data already in your account. Nothing is sent to an AI or anywhere else.',
    'Today and Pending list your open tasks. Tick the circle to complete one; tap the title to edit it.',
    'Up next shows today\'s classes, upcoming events and the next reminders.',
  ]),
  _Guide('Tasks guide', Icons.checklist, [
    'Tap New task (or type in the quick-add box on Home). Give it a title, an optional deadline, a priority and a category, and optionally link it to a course or a goal.',
    'Reminders: choose how long before the deadline you want to be reminded. They fire from alarms on this phone, even when the app is closed.',
    'Repeating tasks: pick daily, weekly, monthly or custom; the next one appears when you complete the current one.',
    'Use the filters, search and sort at the top to find things. Tasks you link to a goal drive that goal\'s progress.',
  ]),
  _Guide('Planner guide', Icons.calendar_month_outlined, [
    'Add a semester with its start and end dates and mark it as current.',
    'Add your courses, then your weekly timetable: pick the course, the weekday and the times. A class repeats every week of its semester, and only inside it. Overlapping classes are refused.',
    'Add exams, quizzes, assignments, events and holidays with dates.',
    'Or use Import timetable to read a photo, PDF or pasted text, review the rows, then save them all at once.',
    'Class reminders are created automatically and move to the next class on their own.',
  ]),
  _Guide('Assistant guide', Icons.auto_awesome_outlined, [
    'The assistant answers questions about your own data and can propose changes. It needs an AI key: open More → Settings → AI providers and add one or more. If one fails, the next in your list is tried.',
    'Ask things like "what is due this week?" or "add a task to submit the report on Friday". Changes are shown as cards you must confirm; it never deletes anything.',
    'Your keys stay on this phone.',
  ]),
  _Guide('Goals guide', Icons.track_changes, [
    'Create a goal with a target date, then use Add task to link tasks to it. Progress is the share of linked tasks that are done. With no linked tasks you set the percentage yourself.',
    'Each active goal shows Ahead, On track or Behind (progress compared with how much of the time to the target date is used), Needs tasks or No target date when there is nothing to measure, and Past target. The sentence next to it shows the numbers.',
    'The Next line names the linked task to do first (earliest deadline).',
  ]),
  _Guide('Grades guide', Icons.school_outlined, [
    'For each course add assessments (quiz, midsem, endsem…) with weight, score and maximum. Kairo shows the weighted total and what you still need.',
    'Enter the final grade for a finished course. The scale is the IIT Bhilai 10-point scale by default and can be changed.',
    'Repeat or failed-course rules differ between institutes, so Kairo does not assume them; check your own rules.',
  ]),
  _Guide('Focus guide', Icons.timer_outlined, [
    'Pick a preset (for example 25 minutes), optionally choose the task or course it is for, and start. A short break follows each block, and an alarm ends it even if the app is closed.',
    'Blocks you finish or stop after at least a minute are saved, with a seven-day chart.',
    'Blocks stopped early are the only "distraction" signal Kairo keeps in your account. The focus guard and screen time are optional, stay on this phone and are off until you turn them on.',
  ]),
  _Guide('Vault guide', Icons.menu_book_outlined, [
    'Notes open on a full page with a formatting bar (bold, italic, headings, lists, checklist, quote, code, link). They are saved as Markdown.',
    'Links store websites and YouTube videos. The browser extension\'s Save this page button adds the page you are on.',
    'Files (PDF, images, text) upload with a progress bar; open one to download it.',
  ]),
  _Guide('Settings guide', Icons.settings_outlined, [
    'Profile, appearance and notifications: edit, then press Save changes (the bar at the bottom shows when something is unsaved).',
    'Reminder health tells you if Android is blocking alarms, and how to fix it.',
    'Your devices: which of your apps is online right now. History on this phone clears what this app remembers locally, not your account data.',
  ]),
];

class InfoScreen extends StatelessWidget {
  const InfoScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Info')),
        body: ListView(children: [
          ListTile(key: const Key('info-about'), leading: const Icon(Icons.info_outline), title: const Text('About Kairo'), subtitle: const Text('What it is, version, star the project'), onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const _AboutScreen()))),
          const Divider(height: 1),
          for (final g in _guides)
            ListTile(leading: Icon(g.icon), title: Text(g.title), trailing: const Icon(Icons.chevron_right), onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => _GuideScreen(g)))),
        ]),
      );
}

class _GuideScreen extends StatelessWidget {
  const _GuideScreen(this.g);
  final _Guide g;
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(g.title)),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          for (final p in g.points) Padding(padding: const EdgeInsets.only(bottom: 12), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Text('•  '), Expanded(child: Text(p, style: const TextStyle(fontSize: 15, height: 1.45)))])),
        ]),
      );
}

class _AboutScreen extends StatelessWidget {
  const _AboutScreen();
  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .6);
    Future<void> open(String url) async { try { await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication); } catch (_) {} }
    return Scaffold(
      appBar: AppBar(title: const Text('About Kairo')),
      body: ListView(padding: const EdgeInsets.all(20), children: [
        Text('Kairo', style: Theme.of(context).textTheme.headlineMedium),
        const SizedBox(height: 8),
        const Text('Kairo is a personal operating system for students and builders: tasks, semesters and timetable, goals, reminders, focus sessions, grades, a notes-and-links vault and an AI assistant that works on your own data, in one account that follows you across the website, Android, Windows, Linux and a browser extension.', style: TextStyle(fontSize: 15, height: 1.45)),
        const SizedBox(height: 12),
        for (final p in const [
          'Offline first. Everything keeps working without a connection and syncs by itself when you are back online. The last sync time is shown on Home.',
          'Private by design. Your data is stored in your own account, readable only by you. AI keys stay on this phone. Mail is only ever read by providers you allow.',
          'Free to run. It runs on free tiers only.',
        ]) Padding(padding: const EdgeInsets.only(bottom: 8), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Text('•  '), Expanded(child: Text(p, style: const TextStyle(fontSize: 14.5, height: 1.4)))])),
        const SizedBox(height: 12),
        FilledButton.icon(key: const Key('star-repo'), onPressed: () => open(repoUrl), icon: const Icon(Icons.star_outline), label: const Text('Star Kairo on GitHub')),
        const SizedBox(height: 8),
        OutlinedButton(onPressed: () => open('$repoUrl/releases/latest'), child: const Text('Download the other apps')),
        const SizedBox(height: 8),
        OutlinedButton(onPressed: () => open('$repoUrl/issues'), child: const Text('Report a problem')),
        const SizedBox(height: 16),
        Text('Version $appVersion · MIT licence · made by Jaswanth Kumar', style: TextStyle(fontSize: 12.5, color: muted)),
      ]),
    );
  }
}
