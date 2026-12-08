import React, { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api.js";
import "./publishing-dashboard.css";

const products = [
  ["Home", "⌂", "#2385d1"],
  ["Calendar", "▣", "#e45548"],
  ["Check-Ins", "✓", "#9d68b0"],
  ["Giving", "♥", "#f0b52c"],
  ["Groups", "✣", "#f0802c"],
  ["People", "♟", "#3285d4"],
  ["Publishing", "▣", "#7d8790"],
  ["Registrations", "◈", "#50a99a"],
  ["Services", "▤", "#5a9e49"],
];

const publishingPages = [
  { id: "me", title: "Me", icon: "◉", badge: "Start page", stage: "Published", visibility: "Always available", date: "" },
  { id: "announcements", title: "Announcements", icon: "▣", stage: "Published", visibility: "In navigation", date: "" },
  { id: "give", title: "Give", icon: "♥", stage: "Published", visibility: "In navigation", date: "August 1, 2026" },
  { id: "groups", title: "Groups", icon: "✣", stage: "Published", visibility: "In navigation", date: "August 1, 2026" },
  { id: "signups", title: "Signups", icon: "↗", stage: "Published", visibility: "In navigation", date: "August 1, 2026" },
  { id: "calendar", title: "Calendar", icon: "▣", stage: "Published", visibility: "Link only", date: "August 1, 2026" },
  { id: "check-ins", title: "Check-Ins", icon: "✓", stage: "Published", visibility: "Link only", date: "August 1, 2026" },
  { id: "home", title: "Home", icon: "▣", stage: "", visibility: "Link only", date: "December 1, 2026" },
  { id: "directory", title: "Directory", icon: "♟", stage: "Draft", visibility: "", date: "" },
];

function PublishingDashboard({ initialDashboardTab = "overview", formPath = "" }) {
  const [section, setSection] = useState("Dashboard");
  const [dashboardTab, setDashboardTab] = useState(initialDashboardTab);
  const [contentTab, setContentTab] = useState("Pages");
  const [customizeTab, setCustomizeTab] = useState("Appearance");
  const [selectedProduct, setSelectedProduct] = useState("Publishing");
  const [menu, setMenu] = useState("");
  const [rowMenu, setRowMenu] = useState("");
  const [pageSearch, setPageSearch] = useState("");
  const [peopleSearch, setPeopleSearch] = useState("");
  const [adminFilter, setAdminFilter] = useState("All administrators");
  const [announcementStatus, setAnnouncementStatus] = useState("Active and scheduled");
  const [notice, setNotice] = useState("");
  const [startPage, setStartPage] = useState("Me");
  const [clearAnalyticsFilter, setClearAnalyticsFilter] = useState(true);
  const [organizationName, setOrganizationName] = useState("");

  useEffect(() => {
    let active = true;
    api("/organization")
      .then((result) => active && setOrganizationName(result.name || ""))
      .catch(() => active && setOrganizationName(""));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    document.title = section === "Dashboard"
      ? "Church Center Dashboard"
      : `${section} · Publishing`;
  }, [section]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const filteredPages = useMemo(() => publishingPages.filter((item) =>
    item.title.toLowerCase().includes(pageSearch.trim().toLowerCase())), [pageSearch]);
  const filteredPeople = [];

  function showNotice(message) {
    setNotice(message);
    setMenu("");
    setRowMenu("");
  }

  function toggleMenu(name) {
    setMenu((current) => current === name ? "" : name);
  }

  function selectSection(nextSection) {
    setSection(nextSection);
    setMenu("");
    setRowMenu("");
  }

  function openDashboardAnalytics() {
    setDashboardTab("analytics");
    setSection("Dashboard");
    setMenu("");
  }

  function openCustomizeTab(tab) {
    setCustomizeTab(tab);
    selectSection("Customize");
  }

  function openContentTab(tab) {
    setContentTab(tab);
    selectSection("Content");
  }

  return (
    <div className="publishing-dashboard">
      <header className="pc-topbar">
        <div className="pc-product-wrap">
          <button type="button" className="pc-product-button" aria-expanded={menu === "products"} onClick={() => toggleMenu("products")}>
            <span className="pc-product-icon">▣</span>{selectedProduct}<span className="pc-chevron">{menu === "products" ? "⌃" : "⌄"}</span>
          </button>
          {menu === "products" && <div className="pc-product-menu" role="menu" aria-label="Choose a product">
            {products.map(([name, icon, color]) => <button type="button" role="menuitem" className={selectedProduct === name ? "selected" : ""} key={name} onClick={() => {
              if (name === "Publishing") {
                setSelectedProduct(name);
                setMenu("");
              } else if (name === "People") {
                showNotice("The People product is not available in this preview.");
              } else {
                showNotice(`${name} is not available in this preview.`);
              }
            }}>
              <span style={{ backgroundColor: color }}>{icon}</span>{name}
            </button>)}
          </div>}
        </div>
        <nav className="pc-topnav" aria-label="Publishing navigation">
          {["Dashboard", "Content", "Customize", "People"].map((item) => <button type="button" className={section === item ? "active" : ""} key={item} onClick={() => selectSection(item)}>{item}</button>)}
        </nav>
        <div className="pc-account-tools">
          <button type="button" className="pc-search-icon" aria-label="Search" onClick={() => showNotice("Search is not available in this local preview.")}>⌕</button>
          <button type="button" className="pc-organization-button" onClick={() => toggleMenu("organization")}>{organizationName || "Organization"}⌄</button>
          <button type="button" className="pc-avatar" aria-label="Account">·</button>
          {menu === "organization" && <div className="pc-account-menu"><strong>{organizationName || "Organization"}</strong><span>Organization settings</span><span>Sign out</span></div>}
        </div>
      </header>

      <main className="pc-main">
        {section === "Dashboard" && <DashboardSection
          tab={dashboardTab}
          onTab={setDashboardTab}
          onViewAnalytics={openDashboardAnalytics}
          formPath={formPath}
          filterVisible={clearAnalyticsFilter}
          onClearFilter={() => setClearAnalyticsFilter(false)}
          onNotice={showNotice}
          menu={menu}
          onMenu={toggleMenu}
          onCustomizeTab={openCustomizeTab}
          onContentTab={openContentTab}
        />}
        {section === "Content" && <ContentSection
          tab={contentTab}
          onTab={setContentTab}
          pages={filteredPages}
          pageSearch={pageSearch}
          onSearch={setPageSearch}
          announcementStatus={announcementStatus}
          onAnnouncementStatus={setAnnouncementStatus}
          menu={menu}
          onMenu={toggleMenu}
          rowMenu={rowMenu}
          onRowMenu={setRowMenu}
          onNotice={showNotice}
          onCustomizeTab={openCustomizeTab}
        />}
        {section === "Customize" && <CustomizeSection
          tab={customizeTab}
          onTab={setCustomizeTab}
          menu={menu}
          onMenu={toggleMenu}
          onNotice={showNotice}
          startPage={startPage}
          onStartPage={setStartPage}
        />}
        {section === "People" && <PeopleSection
          search={peopleSearch}
          onSearch={setPeopleSearch}
          people={filteredPeople}
          adminFilter={adminFilter}
          onAdminFilter={setAdminFilter}
          menu={menu}
          onMenu={toggleMenu}
          rowMenu={rowMenu}
          onRowMenu={setRowMenu}
          onNotice={showNotice}
        />}
        <PublishingFooter />
      </main>
      <aside className="pc-utility-rail" aria-label="Quick links">
        <button aria-label="Help" onClick={() => showNotice("Help resources are not connected in this preview.")}>ⓘ</button>
        <button aria-label="Notifications" onClick={() => showNotice("You have no new notifications.")}>♧</button>
        <button aria-label="Tasks" onClick={() => showNotice("No tasks are available.")}>▣</button>
        <button aria-label="Messages" onClick={() => showNotice("Messaging is not available in this preview.")}>▢</button>
        <button aria-label="More tools" onClick={() => showNotice("More tools are not available in this preview.")}>✣</button>
      </aside>
      {notice && <div className="pc-toast" role="status">{notice}</div>}
    </div>
  );
}

function DashboardSection({ tab, onTab, onViewAnalytics, formPath, filterVisible, onClearFilter, onNotice, menu, onMenu, onCustomizeTab, onContentTab }) {
  return (
    <>
      <header className="pc-page-heading">
        <h1>Church Center Dashboard</h1>
        <div className="pc-heading-actions">
          <div className="pc-menu-anchor">
            <button type="button" className="pc-secondary-button" aria-expanded={menu === "share"} onClick={() => onMenu("share")}>View and share⌄</button>
            {menu === "share" && <SharePopover onNotice={onNotice} />}
          </div>
          <button type="button" className="pc-primary-button" onClick={() => onCustomizeTab("Mobile app")}>Get started with Church Center app</button>
        </div>
      </header>
      <nav className="pc-tabs" aria-label="Dashboard sections">
        <button className={tab === "overview" ? "active" : ""} onClick={() => onTab("overview")}>Overview</button>
        <button className={tab === "analytics" ? "active" : ""} onClick={() => onTab("analytics")}>Analytics</button>
      </nav>
      {tab === "overview"
        ? <DashboardOverview onViewAnalytics={onViewAnalytics} onCustomizeTab={onCustomizeTab} onContentTab={onContentTab} onNotice={onNotice} />
        : <DashboardAnalytics formPath={formPath} filterVisible={filterVisible} onClearFilter={onClearFilter} />}
    </>
  );
}

function DashboardOverview({ onViewAnalytics, onCustomizeTab, onContentTab, onNotice }) {
  const [contentView, setContentView] = useState("In navigation");
  return <div className="pc-dashboard-overview">
    <section className="pc-overview-analytics">
      <header><h2>Analytics overview</h2><button className="pc-secondary-button" onClick={onViewAnalytics}>View analytics</button></header>
      <div className="pc-overview-statline"><span>Last 7 days</span><span>0 unique visitors</span><span>0 total views</span></div>
      <VisitorChart />
    </section>
    <div className="pc-overview-side">
      <section className="pc-overview-card">
        <h2>Add a new</h2>
        <div className="pc-add-new-grid"><button disabled>Page</button><button onClick={() => onContentTab("Announcements")}>Announcement</button><button disabled>＋ Add sermon episode</button></div>
        <p>Upgrade your Publishing plan to create custom pages and sermon episodes. <button onClick={() => onNotice("Upgrade options are not available in this preview.")}>Learn more</button></p>
      </section>
      <section className="pc-overview-card pc-content-card">
        <h2>Church Center content</h2>
        <div className="pc-content-tabs"><button className={contentView === "In navigation" ? "active" : ""} onClick={() => setContentView("In navigation")}>In navigation</button><button className={contentView === "Most visited" ? "active" : ""} onClick={() => setContentView("Most visited")}>Most visited</button></div>
        {contentView === "In navigation"
          ? ["Announcements", "Give", "Groups", "Signups"].map((item, index) => <div className="pc-content-row" key={item}><span>{["⚑", "▧", "♧", "↗"][index]}</span>{item}</div>)
          : <p>Most-visited page data is not available for this period.</p>}
        <button className="pc-secondary-button" onClick={() => onCustomizeTab("Appearance")}>Manage navigation</button>
      </section>
    </div>
  </div>;
}

function VisitorChart() {
  const x = [30, 128, 226, 324, 422, 520, 618, 716];
  const dates = ["Nov 24", "Nov 25", "Nov 26", "Nov 27", "Nov 28", "Nov 29", "Nov 30", "Dec 1"];
  return <div className="pc-visitor-chart">
    <svg viewBox="0 0 760 260" role="img" aria-label="No visitor data in the current period">
      {[30, 75, 120, 165, 210].map((y, index) => <g key={y}><line x1="30" x2="730" y1={y} y2={y} /><text x="8" y={y + 4}>{4 - index}</text></g>)}
      <text className="pc-chart-empty" x="380" y="115">No data in the current period</text>
      {dates.map((date, index) => <text className="pc-chart-date" key={date} x={x[index]} y="232">{date}</text>)}
    </svg>
    <div className="pc-chart-legend"><span />Total visitors</div>
  </div>;
}

function DashboardAnalytics({ formPath, filterVisible, onClearFilter }) {
  const [platform, setPlatform] = useState("App & web");
  const [dateRange, setDateRange] = useState("Last 7 days");
  const [openFilter, setOpenFilter] = useState("");
  const controlsRef = useRef(null);
  const filters = [
    { id: "platform", label: platform, ariaLabel: "Filter analytics by platform", options: ["App & web", "App", "Web"], setValue: setPlatform },
    { id: "date-range", label: dateRange, ariaLabel: "Choose analytics date range", options: ["Last 7 days", "Last 30 days", "Last 90 days", "Last 12 months"], setValue: setDateRange },
  ];

  useEffect(() => {
    if (!openFilter) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!controlsRef.current?.contains(event.target)) setOpenFilter("");
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpenFilter("");
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [openFilter]);

  return <>
    <section className="pc-analytics-card" aria-label="Analytics overview">
      <div className="pc-analytics-metrics">
        <div><strong>0</strong><span>Unique visitors</span></div>
        <div><strong>0</strong><span>Total views</span></div>
      </div>
      <div className="pc-analytics-controls" ref={controlsRef}>
        {filters.map((filter) => <div className="pc-menu-anchor" key={filter.id}>
          <button type="button" aria-label={filter.ariaLabel} aria-haspopup="menu" aria-expanded={openFilter === filter.id} onClick={() => setOpenFilter((current) => current === filter.id ? "" : filter.id)}>{filter.label}⌄</button>
          {openFilter === filter.id && <div className="pc-dropdown" role="menu" aria-label={filter.ariaLabel}>
            {filter.options.map((option) => <button type="button" role="menuitemradio" aria-checked={filter.label === option} className={filter.label === option ? "selected" : ""} key={option} onClick={() => { filter.setValue(option); setOpenFilter(""); }}>{option}</button>)}
          </div>}
        </div>)}
      </div>
      <div className="pc-analytics-chart"><span>No data in the current period</span></div>
      <div className="pc-analytics-legend"><span>Total visitors</span><span>Preceding period</span></div>
    </section>
    {formPath && filterVisible && <div className="pc-analytics-filter"><span>Viewing analytics for {formPath}</span><button onClick={onClearFilter}>× Clear filter</button></div>}
  </>;
}

function ContentSection({ tab, onTab, pages, pageSearch, onSearch, announcementStatus, onAnnouncementStatus, menu, onMenu, rowMenu, onRowMenu, onNotice, onCustomizeTab }) {
  return <>
    <header className="pc-page-heading"><h1>Content</h1></header>
    <nav className="pc-tabs pc-content-tabs-nav" aria-label="Content sections">
      {["Pages", "Announcements", "Sermons"].map((item) => <button className={tab === item ? "active" : ""} key={item} onClick={() => onTab(item)}>{item}</button>)}
    </nav>
    {tab === "Pages" && <section className="pc-content-panel">
      <div className="pc-toolbar">
        <span>{pages.length} pages</span>
        <div className="pc-toolbar-actions">
          <label className="pc-search-field"><span>⌕</span><input value={pageSearch} onChange={(event) => onSearch(event.target.value)} placeholder="Search by title..." /></label>
          <button className="pc-secondary-button" onClick={() => onCustomizeTab("Appearance")}>Manage navigation</button>
          <button className="pc-primary-button" onClick={() => onNotice("Creating pages is not enabled in this preview.")}>Add page</button>
        </div>
      </div>
      <div className="pc-table-wrap"><table className="pc-table">
        <thead><tr><th></th><th>TITLE</th><th>STAGE</th><th>VISIBILITY⌃</th><th>LAST UPDATE</th><th></th></tr></thead>
        <tbody>{pages.map((item) => <tr key={item.id}>
          <td><span className={`pc-page-icon pc-icon-${item.title.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{item.icon}</span></td>
          <td>{item.title}{item.title === "Me" && <span className="pc-start-badge">Start page</span>}</td>
          <td>{item.stage && <span className={`pc-stage-badge ${item.stage === "Draft" ? "draft" : ""}`}>{item.stage}</span>}</td>
          <td>{item.visibility}</td><td>{item.date}</td>
          <td><div className="pc-menu-anchor">
            <button className="pc-row-actions" aria-expanded={rowMenu === item.id} onClick={() => onRowMenu(rowMenu === item.id ? "" : item.id)}>Actions{rowMenu === item.id ? "⌃" : "⌄"}</button>
            {rowMenu === item.id && <div className="pc-dropdown pc-row-menu"><button onClick={() => { onRowMenu(""); onNotice(`Editing ${item.title} is not available in this preview.`); }}>Edit</button><button onClick={() => { onRowMenu(""); onNotice(`Previewing ${item.title} is not available in this preview.`); }}>View on Church Center</button></div>}
          </div></td>
        </tr>)}</tbody>
      </table></div>
      {pages.length === 0 && <div className="pc-no-results">No pages match your search.</div>}
    </section>}
    {tab === "Announcements" && <section className="pc-content-panel pc-announcements-panel">
      <div className="pc-toolbar">
        <div className="pc-menu-anchor">
          <button className="pc-secondary-button" aria-expanded={menu === "announcement-status"} onClick={() => onMenu("announcement-status")}>{announcementStatus}⌄</button>
          {menu === "announcement-status" && <div className="pc-dropdown">{["Active and scheduled", "Inactive", "Archived", "All"].map((status) => <button className={announcementStatus === status ? "selected" : ""} key={status} onClick={() => { onAnnouncementStatus(status); onMenu(""); }}>{status}</button>)}</div>}
        </div>
        <div className="pc-toolbar-actions">
          <label className="pc-search-field"><span>⌕</span><input placeholder="Search by title..." /></label>
          <button className="pc-secondary-button" onClick={() => onCustomizeTab("Appearance")}>Manage announcements page</button>
          <button className="pc-primary-button" onClick={() => onNotice("Creating announcements is not enabled in this preview.")}>Add announcement</button>
        </div>
      </div>
      <div className="pc-empty-announcements">
        <div className="pc-announcement-art" aria-hidden="true"><span>◀</span><b>▤</b></div>
        <h2>Add an announcement</h2><p>You don’t have any announcements yet. Go ahead and<br /> add your first one!</p>
        <button className="pc-secondary-button" onClick={() => onNotice("Creating announcements is not enabled in this preview.")}>Add announcement</button>
      </div>
    </section>}
    {tab === "Sermons" && <section className="pc-sermons-upgrade">
      <div className="pc-microphone-art" aria-hidden="true">♩</div>
      <div><h2>Upgrade available</h2><p>With sermons, you can livestream your service, create an<br /> on-demand audio &amp; video library, publish podcasts,<br /> offer interactive note-taking, and share sermon<br /> resources like group study guides.</p>
        <button className="pc-primary-button" onClick={() => onNotice("Sermons are not enabled for this organization.")}>Learn more</button>
        <small>Want to try sermons for free for 30 days?<br /><a href="#support" onClick={(event) => { event.preventDefault(); onNotice("Contact support to start a free trial."); }}>Contact support to start a free trial</a></small>
      </div>
    </section>}
  </>;
}

function CustomizeSection({ tab, onTab, menu, onMenu, onNotice, startPage, onStartPage }) {
  return <>
    <header className="pc-page-heading">
      <h1>Customize Church Center</h1>
      <div className="pc-heading-actions">
        <div className="pc-menu-anchor"><button className="pc-secondary-button" aria-expanded={menu === "share"} onClick={() => onMenu("share")}>View and share⌄</button>{menu === "share" && <SharePopover onNotice={onNotice} />}</div>
        <div className="pc-menu-anchor"><button className="pc-secondary-button" aria-expanded={menu === "settings"} onClick={() => onMenu("settings")}>Settings⌄</button>
          {menu === "settings" && <div className="pc-dropdown"><button onClick={() => { onTab("Mobile app"); onMenu(""); }}>Mobile app settings</button><button onClick={() => onNotice("Subdomain settings are not available in this preview.")}>Manage subdomain</button></div>}
        </div>
        {tab === "Appearance" && <div className="pc-menu-anchor">
          <button className="pc-primary-button" aria-expanded={menu === "publish"} onClick={() => onMenu("publish")}>Publish⌄</button>
          {menu === "publish" && <div className="pc-dropdown pc-publish-menu"><button disabled>Discard</button><button disabled>Save draft</button><button onClick={() => onNotice("There are no unpublished changes to preview.")}>Preview draft</button></div>}
        </div>}
      </div>
    </header>
    <nav className="pc-tabs pc-content-tabs-nav" aria-label="Customize sections">
      {["Appearance", "Redirects", "Mobile app"].map((item) => <button className={tab === item ? "active" : ""} key={item} onClick={() => onTab(item)}>{item}</button>)}
    </nav>
    {tab === "Appearance" && <AppearanceTab onNotice={onNotice} startPage={startPage} onStartPage={onStartPage} />}
    {tab === "Redirects" && <RedirectsTab onNotice={onNotice} />}
    {tab === "Mobile app" && <MobileAppTab onNotice={onNotice} />}
    {tab === "Appearance" && <PhonePreview />}
  </>;
}

function AppearanceTab({ onNotice, startPage, onStartPage }) {
  const [navRows, setNavRows] = useState(["Announcements", "Give", "Groups", "Signups"]);
  const [addMenu, setAddMenu] = useState(false);
  const [headerColor, setHeaderColor] = useState("Neutral");
  const availableItems = ["Calendar", "Check-Ins", "People"];
  return <div className="pc-customize-layout">
    <div className="pc-customize-settings">
      <section className="pc-settings-card">
        <header><h2>Navigation</h2><div className="pc-menu-anchor">
          <button className="pc-secondary-button" onClick={() => setAddMenu((value) => !value)}>＋ Add item</button>
          {addMenu && <div className="pc-dropdown">{availableItems.map((item) => <button key={item} disabled={navRows.includes(item)} onClick={() => { setNavRows((rows) => [...rows, item]); setAddMenu(false); }}>{item}</button>)}</div>}
        </div></header>
        <div className="pc-navigation-row locked"><span className="pc-grip">♙</span><span>Me</span><small>Start page</small><span className="pc-lock">♙</span></div>
        {navRows.map((item) => <div className="pc-navigation-row" key={item}><span className="pc-grip">⠿</span><span className="pc-nav-item-icon">{pageIcon(item)}</span><span>{item}</span><button className="pc-nav-remove" aria-label={`Remove ${item}`} onClick={() => setNavRows((rows) => rows.filter((row) => row !== item))}>×</button></div>)}
        <h3>Header <span title="Some header items are included by default">ⓘ</span></h3>
        <div className="pc-locked-setting"><b>▣</b><span>Chat <small>(if enabled)</small><small>Team and group conversations</small></span><i>♙</i></div>
        <div className="pc-locked-setting"><b>♧</b><span>Notifications<small>Requests and reminders</small></span><i>♙</i></div>
      </section>
      <section className="pc-settings-card pc-start-page-card">
        <h2>Start page</h2><p>Start page <span title="Choose the page people see first">ⓘ</span></p>
        <label className={startPage === "Home" ? "selected" : ""}><input type="radio" name="start-page" checked={startPage === "Home"} onChange={() => onStartPage("Home")} /><span><b>⌂ Home</b><small>Your church’s custom homepage</small></span></label>
        <label className={startPage === "Me" ? "selected" : ""}><input type="radio" name="start-page" checked={startPage === "Me"} onChange={() => onStartPage("Me")} /><span><b>◉ Me</b><small>The member’s personalized dashboard with their schedule, activity,<br /> involvement, and personal info</small></span></label>
      </section>
      <section className="pc-settings-card pc-theme-card">
        <h2>Theme</h2><div className="pc-settings-card-body">
          <div className="pc-theme-heading">Color selection <span>Customize ◯</span></div>
          <div className="pc-upgrade-box"><b>◉ church center</b><p>This is the default Church Center color palette. To customize your theme,<br /> <a href="#upgrade" onClick={(event) => { event.preventDefault(); onNotice("Upgrade options are not available in this preview."); }}>upgrade your Publishing plan.</a></p><button className="pc-secondary-button" onClick={() => onNotice("Upgrade options are not available in this preview.")}>Upgrade</button></div>
          <div className="pc-theme-heading">App header color</div>
          <label className={`pc-radio-card ${headerColor === "Theme" ? "selected" : ""}`}><input type="radio" name="header-color" checked={headerColor === "Theme"} onChange={() => setHeaderColor("Theme")} /><span>Theme<small>Match your Church Center theme colors</small></span></label>
          <label className={`pc-radio-card ${headerColor === "Neutral" ? "selected" : ""}`}><input type="radio" name="header-color" checked={headerColor === "Neutral"} onChange={() => setHeaderColor("Neutral")} /><span>Neutral<small>Use a neutral, native app header</small></span></label>
        </div>
      </section>
      <section className="pc-settings-card pc-logo-card"><h2>Church Center logo</h2><div className="pc-settings-card-body"><p>Logo updates are immediately saved and visible shortly after uploading.</p><div className="pc-logo-placeholders"><button onClick={() => onNotice("Logo uploads are not available in this preview.")}>▧<small>Light mode</small></button><button onClick={() => onNotice("Logo uploads are not available in this preview.")}>▧<small>Dark mode</small></button></div></div></section>
    </div>
  </div>;
}

function PhonePreview() {
  const [previewMode, setPreviewMode] = useState("Light");
  return <aside className="pc-phone-preview">
    <div className="pc-phone-preview-heading">In-app preview<div><button className={previewMode === "Light" ? "active" : ""} onClick={() => setPreviewMode("Light")}>☼ Light</button><button className={previewMode === "Dark" ? "active" : ""} onClick={() => setPreviewMode("Dark")}>☾ Dark</button></div></div>
    <div className={`pc-phone ${previewMode === "Dark" ? "dark" : ""}`}>
      <div className="pc-phone-status">12:12 ▰ <span>▴ ◉ ▰</span></div>
      <div className="pc-phone-top"><span>Section Title</span><b>▣ ♧</b></div>
      <h2>This is a header with a link</h2><p>This represents text that might show up in your app. The main text won’t change based on your color choice. However, if there’s a link, that will change to match your selected color value.</p><a href="#preview" onClick={(event) => event.preventDefault()}>This represents a link</a>
      <div className="pc-phone-actions"><button>⚙ A Button</button><button>Actions⌄</button></div>
      <div className="pc-phone-nav"><span>◉<small>Me</small></span><span>⚑<small>Announcements</small></span><span>▧<small>Give</small></span><span>♧<small>Groups</small></span><span>↗<small>Signups</small></span></div>
      <div className="pc-phone-home-indicator" />
    </div>
  </aside>;
}

function RedirectsTab({ onNotice }) {
  return <div className="pc-redirect-page">
    <button className="pc-text-link" onClick={() => onNotice("Create NFC tags with Planning Center Links.")}>Want to create NFC (Tap) tags?</button>
    <button className="pc-primary-button pc-add-redirect" onClick={() => onNotice("Creating redirects is not enabled in this preview.")}>Add a redirect</button>
    <div className="pc-redirect-empty"><div className="pc-redirect-art">↗</div><h2>Add a redirect</h2><p>Create a redirect to give your congregation a short,<br /> memorable link to any page.</p></div>
  </div>;
}

function MobileAppTab({ onNotice }) {
  return <div className="pc-mobile-page">
    <div className="pc-info-callout"><span>ⓘ</span><div><strong>Getting ready to launch the Church Center app?</strong><p>Launch in a way that makes it easy for your congregation to get started by following our launch task list.</p></div><button className="pc-primary-button" onClick={() => onNotice("The launch task list is not available in this preview.")}>Get the task list</button></div>
    <div className="pc-warning-callout"><span>⚠</span><div><strong>Some settings are only available to Organization admins.</strong><p>Organization admins have special permissions to add or remove people,<br /> change billing information, and export data. Contact an organization<br /> administrator if you need help with these settings.</p></div></div>
    <section className="pc-mobile-app-card">
      <header><span>◉</span><strong>Church Center mobile app</strong><label className="pc-switch"><input type="checkbox" disabled aria-label="Church Center app is disabled until a campus is added" /><i /></label></header>
      <div className="pc-mobile-app-body"><p>In the Church Center app, your congregation can explore, engage, and get involved throughout the week. Your congregation can download the Church Center app for free on iOS and Android.</p><p>To learn more, <a href="#read" onClick={(event) => { event.preventDefault(); onNotice("Church Center app resources are not connected in this preview."); }}>read</a> or <a href="#watch" onClick={(event) => { event.preventDefault(); onNotice("Church Center app resources are not connected in this preview."); }}>watch</a> an overview of everything your congregation can do in Church Center.</p>
        <div className="pc-warning-callout pc-campus-warning"><span>⚠</span><div>To enable Church Center app, you need to add a campus location. This will enable your congregation to search for your church geographically.<div><button disabled>Add a campus location</button><button className="pc-secondary-button" onClick={() => onNotice("Campus locations are not available in this preview.")}>Learn more</button></div></div></div>
      </div>
    </section>
    <section className="pc-share-card">
      <h2>Share Church Center with your congregation</h2>
      <div className="pc-share-card-body">
        <h3>App setup link</h3><p>This is your church’s unique setup link for the Church Center app. When you tap this link on a mobile device, you’ll see links to download the app. Once the app installs, it will have your church pre-selected — no extra steps required!</p>
        <ShareUrl onNotice={onNotice} />
        <div className="pc-qr-placeholder"><p>Share this code with your congregation to give them easy access to this URL on Church Center.</p><div aria-label="QR code placeholder">▦</div><button className="pc-secondary-button" onClick={() => onNotice("QR code download is not available in this preview.")}>Download QR code</button></div>
        <h3>NFC (Tap) tags and QR codes</h3><p>With Planning Center Links, you can create NFC tags and QR codes for any Church Center page, including your setup link! <a href="#download" onClick={(event) => { event.preventDefault(); onNotice("The app store link is not available in this preview."); }}>Download the app</a> or <a href="#learn" onClick={(event) => { event.preventDefault(); onNotice("More information is not available in this preview."); }}>learn more</a>.</p>
        <h3>Mobile app stores</h3><p>When you use these links to download the app, your church will be pre-selected after it installs.</p><div className="pc-app-store-badges"><span>　App Store</span><span>▶　Google Play</span></div>
      </div>
    </section>
    <section className="pc-share-card pc-promo-card"><h2>Church Center promotional video and templates</h2><div><div className="pc-video-placeholder">▶<small>0:55　━━━━━━━━</small></div><p>Generate a custom promotional video to encourage your congregants to download the Church Center app. Select which Planning Center features you want to highlight, and we’ll take care of the rest!<button className="pc-primary-button" onClick={() => onNotice("Promotional videos are not available in this preview.")}>Get started</button></p></div><footer><a href="#templates" onClick={(event) => event.preventDefault()}>↗ Download promotional templates</a><a href="#guide" onClick={(event) => event.preventDefault()}>↗ Church Center rollout and promotion guide</a></footer></section>
  </div>;
}

function SharePopover({ onNotice }) {
  const publicUrl = `${window.location.origin}/church-center/announcements`;
  return <div className="pc-dropdown pc-share-popover">
    <div className="pc-share-url"><span>{publicUrl}</span><button aria-label="Copy link" onClick={() => copyUrl(publicUrl, onNotice)}>▣</button><button aria-label="Show QR code" onClick={() => onNotice("QR code preview is not available.")}>▦</button><button aria-label="Open link" onClick={() => window.open(publicUrl, "_blank", "noopener,noreferrer")}>↗</button></div>
    <button className="pc-text-link" onClick={() => onNotice("Create NFC tags with Planning Center Links.")}>Create NFC (tap) tags with Planning Center Links</button>
  </div>;
}

function ShareUrl({ onNotice }) {
  const setupUrl = `${window.location.origin}/church-center/login`;
  return <div className="pc-share-url pc-share-url-full"><span>{setupUrl}</span><button aria-label="Copy setup link" onClick={() => copyUrl(setupUrl, onNotice)}>▣</button><button aria-label="Open setup link" onClick={() => window.open(setupUrl, "_blank", "noopener,noreferrer")}>↗</button></div>;
}

function PeopleSection({ search, onSearch, people: rows, adminFilter, onAdminFilter, menu, onMenu, rowMenu, onRowMenu, onNotice }) {
  return <>
    <header className="pc-page-heading"><h1>People</h1><button className="pc-primary-button" onClick={() => onNotice("Adding people is not enabled in this preview.")}>Add person</button></header>
    <section className="pc-people-panel">
      <div className="pc-toolbar"><span>{rows.length} {rows.length === 1 ? "person" : "people"}</span><div className="pc-toolbar-actions">
        <div className="pc-menu-anchor"><button className="pc-secondary-button" aria-expanded={menu === "admins"} onClick={() => onMenu("admins")}>{adminFilter}⌄</button>
          {menu === "admins" && <div className="pc-dropdown">{["All administrators", "Organization administrators", "Publishing administrators"].map((filter) => <button className={adminFilter === filter ? "selected" : ""} key={filter} onClick={() => { onAdminFilter(filter); onMenu(""); }}>{filter}</button>)}</div>}
        </div>
        <label className="pc-search-field"><span>⌕</span><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Search by name, email or phone..." /></label>
      </div></div>
      <div className="pc-table-wrap"><table className="pc-table pc-people-table">
        <thead><tr><th></th><th>FIRST NAME</th><th>LAST NAME</th><th>EMAIL</th><th>PHONE NUMBER</th><th>ORGANIZATION ADMIN</th><th></th></tr></thead>
        <tbody>{rows.map((person) => {
          const fullName = `${person.first} ${person.last}`;
          return <tr key={fullName}><td><span className="pc-person-avatar">{person.first[0]}{person.last[0]}</span></td><td>{person.first}</td><td>{person.last}</td><td>{person.email}</td><td>{person.phone}</td><td>{person.admin ? <span className="pc-admin-check">✓</span> : ""}</td><td><div className="pc-menu-anchor">
            <button className="pc-row-actions" aria-expanded={rowMenu === fullName} onClick={() => onRowMenu(rowMenu === fullName ? "" : fullName)}>Actions{rowMenu === fullName ? "⌃" : "⌄"}</button>
            {rowMenu === fullName && <div className="pc-dropdown pc-row-menu"><button onClick={() => { onRowMenu(""); onNotice("The People app is not connected in this preview."); }}>Open in People</button><button onClick={() => { onRowMenu(""); onNotice("Permissions are managed by the People app."); }}>Manage permissions</button></div>}
          </div></td></tr>;
        })}</tbody>
      </table></div>
      {rows.length === 0 && <div className="pc-no-results">{search || adminFilter !== "All administrators" ? "No people match the selected filters." : "No people are available in this preview."}</div>}
    </section>
  </>;
}

function PublishingFooter() {
  return <footer className="pc-footer"><div><span>Privacy Policy</span><span>Terms of Service</span><span>Help</span></div><strong>▣ planning center</strong><div><span>Organization</span><span>Current user</span></div></footer>;
}

function pageIcon(title) {
  const found = publishingPages.find((item) => item.title === title);
  return found?.icon || "▣";
}

async function copyUrl(url, onNotice) {
  if (!navigator.clipboard?.writeText) {
    onNotice("Clipboard access is unavailable. Select and copy the URL manually.");
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    onNotice("Link copied.");
  } catch {
    onNotice("Unable to copy the link. Select and copy the URL manually.");
  }
}

export default PublishingDashboard;
