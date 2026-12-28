/** What the AI may look at. Each one is off until the Admin turns it on (PRD M02). */
export const SCOPES = {
  money: { name: "Balance", sends: "Account-এর নাম ও balance, আয়, ব্যয়, category আর note। ধারের entry-তে মানুষটার নামও থাকে" },
  attendance: { name: "Attendance", sends: "Class-এর নাম, হাজিরা ও হার" },
  tasks: { name: "Tasks", sends: "কাজের নাম, তারিখ ও সময়" },
  bills: { name: "Bills", sends: "Bill-এর নাম, টাকা ও শেষ তারিখ" },
  notes: { name: "Notes", sends: "প্রশ্নের সঙ্গে মেলে এমন note-এর লেখা" },
  documents: { name: "Documents", sends: "শুধু সাধারণ document-এর নাম, folder ও মেয়াদ। ভেতরের লেখা নয়, Locked document তো নয়ই" },
} as const;
export type Scope = keyof typeof SCOPES;
export const SCOPE_KEYS = Object.keys(SCOPES) as Scope[];
export const isScope = (text: string): text is Scope => text in SCOPES;
