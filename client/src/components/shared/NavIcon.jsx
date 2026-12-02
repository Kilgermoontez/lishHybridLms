const paths = {
  overview: <><path d="M3 10.8 12 3l9 7.8" /><path d="M5.5 9.5V21h13V9.5M9 21v-7h6v7" /></>,
  courses: <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M8 3v18M8 9h13M12 14h5" /></>,
  homepage: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M8 9v11M12 14h5M12 17h4" /></>,
  applications: <><path d="M4 6h16v12H4z" /><path d="m4 7 8 6 8-6" /></>,
  payments: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M7 15h4" /></>,
  people: <><circle cx="9" cy="8" r="3" /><path d="M3 20c.5-4 2.5-6 6-6s5.5 2 6 6M16 4.5a3 3 0 0 1 0 6M17 13c2.5.5 3.8 2.8 4 5.5" /></>,
  logs: <><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 12h7M9 16h7" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
  assignments: <><path d="M7 3h10l3 3v15H7z" /><path d="M17 3v4h3M3 7h4M3 12h4M3 17h4M10 13l2 2 4-5" /></>,
  resources: <><path d="M4 4h6l2 2h8v14H4z" /><path d="M4 9h16M8 13h7M8 16h5" /></>,
  practical: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m5 12 7 4 7-4M5 16l7 4 7-4" /></>,
  learning: <><path d="M3 5.5 12 3l9 2.5-9 4.5-9-4.5Z" /><path d="M5 10v6l7 4 7-4v-6M12 10v10" /></>,
  explore: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5M8 10.5h5M10.5 8v5" /></>,
  reviews: <><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" /></>,
  profile: <><circle cx="12" cy="8" r="4" /><path d="M4.5 21c.7-4.4 3.2-7 7.5-7s6.8 2.6 7.5 7" /></>,
};

export default function NavIcon({ name }) {
  return <svg className="nav-icon-svg" viewBox="0 0 24 24" aria-hidden="true">{paths[name] || paths.overview}</svg>;
}
