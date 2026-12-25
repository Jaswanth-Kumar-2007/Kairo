import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { APP_VERSION } from '../data/store';
import { isDesktop } from '../lib/platform';

const REPO = 'https://github.com/Jaswanth-Kumar-2007/Kairo';

interface Guide { id: string; title: string; body: ReactNode }
const L = ({ to, children }: { to: string; children: ReactNode }) => <Link to={to}>{children}</Link>;

const GUIDES: Guide[] = [
  { id: 'home', title: 'Home guide', body: <>
    <p>Home shows your day on one screen.</p>
    <ul>
      <li><b>The summary box</b> at the top lists what is due today, how your goals are pacing, and what happened yesterday (tasks done, focus minutes, deadlines missed, focus blocks stopped early). It is worked out on your device from data already in your account. Nothing is sent to an AI or anywhere else.</li>
      <li><b>Today</b> and <b>Pending</b> list your open tasks. Tick the circle to complete one; click the title to edit it.</li>
      <li><b>Up next</b> shows today's classes, upcoming events and the next reminders.</li>
      <li><b>This week</b> is a review of the last seven days with suggestions. Each suggestion has a "Why am I seeing this?" note showing the numbers behind it.</li>
    </ul></> },
  { id: 'tasks', title: 'Tasks guide', body: <>
    <p>Everything you need to do, in one list: <L to="/tasks">Tasks</L>.</p>
    <ul>
      <li>Press <b>New task</b> (or type in the quick-add box on Home). Give it a title, an optional deadline, a priority, a category, and optionally link it to a course or a goal.</li>
      <li><b>Reminders:</b> choose how long before the deadline you want to be reminded. They are delivered by the Android app and the desktop mascot, even when the app is closed on Android.</li>
      <li><b>Repeating tasks</b>: pick daily, weekly, monthly or custom; the next one appears when you complete the current one.</li>
      <li>Use the filters, search and sort at the top to find things. Deleting a task is reversible for a short while on the device that deleted it.</li>
      <li>Tasks you link to a goal drive that goal's progress.</li></ul></> },
  { id: 'planner', title: 'Planner guide', body: <>
    <p>The <L to="/planner">Planner</L> is where you set up your semester.</p>
    <ol>
      <li>Add a <b>semester</b> with its start and end dates and mark it as current.</li>
      <li>Add your <b>courses</b> (code, name, credits).</li>
      <li>Add your <b>weekly timetable</b>: pick the course, the weekday and the times. A class repeats every week of its semester, and only inside it. Overlapping classes are refused.</li>
      <li>Add <b>exams, quizzes, assignments, events and holidays</b> with dates.</li>
      <li>Or press <b>Import timetable</b> to read a photo, PDF or pasted text, review the rows, then save them all at once.</li></ol>
    <p>Class reminders are created automatically and move to the next class on their own.</p></> },
  ...(!isDesktop() ? [{ id: 'calendar', title: 'Calendar guide', body: <>
    <p>The <L to="/calendar">Calendar</L> (website only) shows everything dated in one place: classes, exams, quizzes, assignments, events, holidays, task deadlines and goal target dates.</p>
    <ul>
      <li>Switch between <b>Month</b>, <b>Week</b> and <b>Day</b>. In month view, click a day to see its plan; "+N more" opens the day.</li>
      <li>Your weekly classes appear on their weekday for every week of the semester you set in the Planner.</li>
      <li>Use the filters to hide kinds you do not need. Keys: ← → move, T today, M / W / D change view.</li>
      <li>Click any item for details and a link to where you edit it. The calendar is read-only; changes are made in the Planner, Tasks or Goals.</li></ul></> }] : []),
  { id: 'goals', title: 'Goals guide', body: <>
    <p><L to="/goals">Goals</L> are things you are working toward over weeks or months.</p>
    <ul>
      <li>Create a goal, give it a <b>target date</b>, then use <b>Add task</b> to link tasks to it. Progress is the share of linked tasks that are done. With no linked tasks you set the percentage yourself.</li>
      <li>Each active goal shows a pace label: <b>Ahead</b>, <b>On track</b> or <b>Behind</b> (progress compared with how much of the time to the target date is used), <b>Needs tasks</b> or <b>No target date</b> when there is nothing to measure, and <b>Past target</b>. The sentence next to it shows the numbers.</li>
      <li>The <b>Next</b> line names the linked task to do first (earliest deadline).</li></ul></> },
  { id: 'grades', title: 'Grades guide', body: <>
    <p><L to="/grades">Grades</L> turns marks into a GPA and CGPA.</p>
    <ul>
      <li>For each course add assessments (quiz, midsem, endsem…) with weight, score and maximum. Kairo shows the weighted total and what you still need.</li>
      <li>Enter the final grade for a finished course. The scale used is the IIT Bhilai 10-point scale by default, and can be changed.</li>
      <li>Repeat or failed-course rules differ between institutes, so Kairo does not assume them; check your own rules.</li></ul></> },
  { id: 'focus', title: 'Focus guide', body: <>
    <p><L to="/focus">Focus</L> is a timer for study blocks.</p>
    <ul>
      <li>Pick a preset (for example 25 minutes), optionally choose the task or course it is for, and press Start. A short break follows each block.</li>
      <li>Blocks you finish or stop after at least a minute are saved. History and the seven-day chart sit on the right.</li>
      <li>Blocks stopped early are the only "distraction" signal Kairo keeps. It never records what you did instead.</li>
      <li>The desktop app can show a mascot timer; Android can run a focus guard. Both are optional and off until you turn them on.</li></ul></> },
  { id: 'vault', title: 'Vault guide', body: <>
    <p>The <L to="/vault">Vault</L> keeps notes, links and files.</p>
    <ul>
      <li><b>Notes</b> open on a full page with a formatting bar (bold, italic, headings, lists, checklist, quote, code, link). They are saved as Markdown.</li>
      <li><b>Links</b> store websites and YouTube videos. The browser extension's <b>Save this page</b> button adds the page you are on, including playlists.</li>
      <li><b>Files</b> (PDF, images, text) upload with a progress bar; open one to download it.</li>
      <li>Tag items and link them to a course to find them later.</li></ul></> },
  { id: 'assistant', title: 'Assistant guide', body: <>
    <p>The <L to="/assistant">Assistant</L> answers questions about your own data and can propose changes.</p>
    <ul>
      <li>It needs an AI key. Open <L to="/settings">Settings → AI providers</L> and add one or more. If one fails, the next in your list is tried.</li>
      <li>Ask things like "what is due this week?" or "add a task to submit the report on Friday". Changes are shown as cards you must <b>confirm</b>; it never deletes anything.</li>
      <li>"Find to-dos in my Gmail" reads recent mail (read-only) and proposes tasks. Mail is only sent to providers you have allowed to read private data, and never anywhere else.</li>
      <li>Your keys stay on the device you typed them on.</li></ul></> },
  { id: 'settings', title: 'Settings guide', body: <>
    <p><L to="/settings">Settings</L> changes how Kairo behaves.</p>
    <ul>
      <li><b>Profile, appearance, notifications:</b> edit, then press <b>Save changes</b> (the bar at the bottom shows when something is unsaved).</li>
      <li><b>Your devices:</b> which of your apps is online right now.</li>
      <li><b>Your data:</b> export everything to one file, or restore from one. Restoring only adds what is missing.</li>
      <li><b>History on this device:</b> clears what this app remembers locally, not your account data.</li>
      <li><b>Delete account</b> removes your account and files.</li></ul></> },
];

function About() {
  return (
    <div className="stack" data-testid="about">
      <h2 style={{ margin: 0 }}>About Kairo</h2>
      <p>Kairo is a personal operating system for students and builders: tasks, semesters and timetable, goals, reminders, focus sessions, grades, a notes-and-links vault and an AI assistant that works on your own data, in one account that follows you across the website, Android, Windows, Linux and a browser extension.</p>
      <ul>
        <li><b>Offline first.</b> Everything keeps working without a connection and syncs when you are back online. The last sync time is shown in the left bar.</li>
        <li><b>Private by design.</b> Your data is stored in your own account, readable only by you. AI keys stay on the device. Mail is only ever read by providers you allow.</li>
        <li><b>Free to run.</b> It runs on free tiers only.</li></ul>
      <p className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
        <a className="btn primary" href={REPO} target="_blank" rel="noreferrer">★ Star Kairo on GitHub</a>
        <a className="btn" href={`${REPO}/releases/latest`} target="_blank" rel="noreferrer">Download the apps</a>
        <a className="btn" href={`${REPO}/issues`} target="_blank" rel="noreferrer">Report a problem</a></p>
      <div className="small muted">Version {APP_VERSION} · MIT licence · made by Jaswanth Kumar</div>
    </div>
  );
}

export function InfoPage() {
  const [sel, setSel] = useState('about');
  const g = GUIDES.find((x) => x.id === sel);
  return (
    <>
      <div className="page-head"><div><h1>Info</h1><div className="sub">How each page works, and about Kairo.</div></div></div>
      <div className="info-layout" data-testid="info">
        <nav className="info-nav" aria-label="Guides">
          <button aria-current={sel === 'about'} onClick={() => setSel('about')}>About</button>
          {GUIDES.map((x) => <button key={x.id} aria-current={sel === x.id} onClick={() => setSel(x.id)}>{x.title}</button>)}
        </nav>
        <article className="info-body">{sel === 'about' ? <About /> : g && <div className="stack"><h2 style={{ margin: 0 }}>{g.title}</h2>{g.body}</div>}</article>
      </div>
    </>
  );
}
