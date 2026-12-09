import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, API_BASE_URL, jsonBody } from "./api.js";
import PublishingDashboard from "./PublishingDashboard.jsx";

const navigation = [
  { id: "overview", label: "Overview", glyph: "◫" },
  { id: "lists", label: "Lists", glyph: "☷" },
  { id: "workflows", label: "Workflows", glyph: "⇢" },
  { id: "forms", label: "Forms", glyph: "▤" },
  { id: "people", label: "People", glyph: "♧" },
  { id: "access", label: "Staff access", glyph: "♙" },
  { id: "stepstone", label: "Stepstone House", glyph: "⌂" },
];

const stepstonePortalUrl = (() => {
  const configuredUrl = import.meta.env.VITE_STEPSTONE_PORTAL_URL?.trim();
  if (!configuredUrl) return null;

  try {
    const url = new URL(configuredUrl, window.location.origin);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
})();

const listRuleSubjects = [
  { value: "calendar", label: "Calendar", unavailable: true },
  { value: "check_ins", label: "Check-Ins", unavailable: true },
  { value: "giving", label: "Giving", unavailable: true },
  { value: "groups", label: "Groups", unavailable: true },
  { value: "people", label: "People" },
  { value: "publishing", label: "Publishing", unavailable: true },
  { value: "registrations", label: "Registrations", unavailable: true },
  { value: "services", label: "Services", unavailable: true },
];

const listRuleFields = [
  { value: "given_name", label: "Given name", type: "text", category: "Name" },
  { value: "first_name", label: "First name", type: "text", category: "Name" },
  { value: "middle_name", label: "Middle name", type: "text", category: "Name" },
  { value: "last_name", label: "Last name", type: "text", category: "Name" },
  { value: "nickname", label: "Nickname", type: "text", category: "Name" },
  { value: "prefix", label: "Prefix", type: "text", category: "Name", unavailable: true },
  { value: "suffix", label: "Suffix", type: "text", category: "Name", unavailable: true },
  { value: "email", label: "Email address", type: "text", category: "Contact" },
  { value: "email_delivery_status", label: "Email delivery status", type: "text", category: "Contact", unavailable: true },
  { value: "phone", label: "Phone number", type: "text", category: "Contact" },
  { value: "address", label: "Address", type: "text", category: "Contact" },
  { value: "street_address", label: "Street address", type: "text", category: "Contact" },
  { value: "city", label: "City", type: "text", category: "Contact" },
  { value: "province", label: "Province", type: "text", category: "Contact" },
  { value: "postal_code", label: "Postal code", type: "text", category: "Contact" },
  { value: "country", label: "Country", type: "text", category: "Contact" },
  { value: "photo", label: "Photo", type: "text", category: "Photo", unavailable: true },
  { value: "membership_type", label: "Membership type", type: "membership", category: "Membership" },
  { value: "campus", label: "Campus", type: "text", category: "Campus", unavailable: true },
  { value: "age", label: "Age", type: "number", category: "Demographics" },
  { value: "birthdate", label: "Birthdate (with year)", type: "date", category: "Demographics" },
  { value: "birthday_any_year", label: "Birthday (any year)", type: "dateAnyYear", category: "Demographics" },
  { value: "gender", label: "Gender", type: "gender", category: "Demographics" },
  { value: "person_type", label: "Adult/Child", type: "personType", category: "Life stage" },
  { value: "marital_status", label: "Marital status", type: "maritalStatus", category: "Life stage" },
  { value: "years_married", label: "Years Married", type: "number", category: "Life stage", unavailable: true },
  { value: "anniversary", label: "Anniversary (with year)", type: "date", category: "Life stage" },
  { value: "anniversary_any_year", label: "Anniversary (any year)", type: "dateAnyYear", category: "Life stage" },
  { value: "school_type", label: "School type", type: "text", category: "School", unavailable: true },
  { value: "grade", label: "Grade", type: "number", category: "School" },
  { value: "graduation_year", label: "Graduation year", type: "number", category: "School" },
  { value: "medical_notes", label: "Medical notes", type: "text", category: "Medical notes" },
  { value: "facebook", label: "Facebook", type: "text", category: "Social profiles", unavailable: true },
  { value: "twitter", label: "Twitter", type: "text", category: "Social profiles", unavailable: true },
  { value: "linkedin", label: "LinkedIn", type: "text", category: "Social profiles", unavailable: true },
  { value: "instagram", label: "Instagram", type: "text", category: "Social profiles", unavailable: true },
  { value: "inactive_reason", label: "Inactive reason", type: "text", category: "Profile meta", unavailable: true },
  { value: "inactive_date", label: "Inactive date", type: "date", category: "Profile meta", unavailable: true },
  { value: "status", label: "Profile status", type: "status", category: "Profile meta" },
  { value: "created_at", label: "Created", type: "date", category: "Profile meta" },
  { value: "updated_at", label: "Last updated", type: "date", category: "Profile meta" },
  { value: "households", label: "Households", type: "boolean", category: "Households" },
  { value: "notes", label: "Notes", type: "text", category: "Notes" },
  { value: "in_a_list", label: "In a list", type: "text", category: "Lists", unavailable: true },
  { value: "forms", label: "Forms", type: "text", category: "Forms", unavailable: true },
  { value: "directory_status", label: "Directory", type: "text", category: "Directory" },
  { value: "permissions", label: "Permissions", type: "text", category: "Permissions", unavailable: true },
  { value: "mobile_apps_usage", label: "Planning Center’s mobile apps usage", type: "text", category: "Apps", unavailable: true },
  { value: "integration_usage", label: "Third-party integration usage", type: "text", category: "Apps", unavailable: true },
  { value: "login_security", label: "Planning Center login & security", type: "text", category: "Products", unavailable: true },
  { value: "any_workflow", label: "Any Workflow", type: "text", category: "Workflows", unavailable: true },
];

const listRuleOperators = {
  text: [["contains", "contains"], ["is", "is"], ["is_not", "is not"], ["is_empty", "is empty"], ["is_not_empty", "is not empty"]],
  gender: [["is", "is"], ["is_not", "is not"], ["is_empty", "is empty"], ["is_not_empty", "is not empty"]],
  personType: [["is", "is"]],
  status: [["is", "is"], ["is_not", "is not"]],
  membership: [["is", "is"], ["is_not", "is not"], ["is_empty", "is empty"], ["is_not_empty", "is not empty"]],
  maritalStatus: [["is", "is"], ["is_not", "is not"], ["is_empty", "is empty"], ["is_not_empty", "is not empty"]],
  number: [["is", "is"], ["greater_than", "greater than"], ["less_than", "less than"], ["is_empty", "is empty"], ["is_not_empty", "is not empty"]],
  boolean: [["is", "is"], ["is_not", "is not"]],
  date: [["on", "is on"], ["before", "is before"], ["after", "is after"], ["is_empty", "is empty"], ["is_not_empty", "is not empty"]],
  dateAnyYear: [["on", "is on"], ["is_empty", "is empty"], ["is_not_empty", "is not empty"]],
};

const emptyDashboard = {
  organization: "",
  people_count: 0,
  inactive_count: 0,
  children_count: 0,
  household_count: 0,
  gender_counts: [],
  age_groups: [],
  membership_counts: [],
  potential_duplicate_count: 0,
  recent_people: [],
};

function initials(name = "") {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
}

function formatDate(value) {
  if (!value) return "—";
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatNumericDate(value) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", { month: "numeric", day: "numeric", year: "numeric" });
}

function formatRelativeDate(value) {
  if (!value) return "—";
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return formatDate(value);
  const days = Math.floor((Date.now() - timestamp) / 86400000);
  if (days < 0) return formatDate(value);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return months === 1 ? "About a month ago" : `About ${months} months ago`;
  const years = Math.floor(months / 12);
  return years === 1 ? "About a year ago" : `About ${years} years ago`;
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function peopleQuery(filters) {
  const { status, search } = filters;
  const params = new URLSearchParams({ status, search });
  if (filters.gender) params.set("gender", filters.gender);
  if (filters.personType !== "all") params.set("is_child", filters.personType === "child" ? "true" : "false");
  for (const key of ["birthday", "anniversary", "min_age", "max_age", "directory_status", "grade", "marital_status", "membership_type"]) {
    if (filters[key]) params.set(key, filters[key]);
  }
  return params.toString();
}

function Avatar({ name, small = false }) {
  return <span className={`avatar${small ? " avatar-small" : ""}`}>{initials(name)}</span>;
}

function Modal({ title, onClose, children, wide = false }) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`modal${wide ? " modal-wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header className="modal-header">
          <h2 id="modal-title">{title}</h2>
          <button className="icon-button" aria-label="Close dialog" onClick={onClose}>×</button>
        </header>
        {children}
      </section>
    </div>
  );
}

function App() {
  const searchParams = new URLSearchParams(window.location.search);
  if (window.location.pathname.startsWith("/church-center/")) return <ChurchCenterPublicPage />;
  if (window.location.pathname.startsWith("/people/forms/")) return <ChurchCenterPublicFormPage />;
  return <StaffAccessGate>
    {searchParams.get("churchCenter") === "analytics"
      ? <PublishingDashboard initialDashboardTab="analytics" formPath={searchParams.get("formPath") || ""} />
      : searchParams.get("churchCenter") === "publishing"
        ? <PublishingDashboard />
        : <ManagementApp />}
  </StaffAccessGate>;
}

function StaffAccessGate({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api("/auth/me")
      .then((result) => {
        if (active) setSession(result);
      })
      .catch((reason) => {
        if (active) setError(reason.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!loading && !error && !session?.authenticated) {
      const next = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
      window.location.replace(`/church-center/login?next=${next}`);
    }
  }, [loading, error, session]);

  async function signOut() {
    setError("");
    try {
      await api("/auth/logout", { method: "POST" });
      setSession({ authenticated: false });
    } catch (reason) {
      setError(reason.message);
    }
  }

  if (loading) {
    return <main className="staff-access-gate"><p>Checking staff access…</p></main>;
  }
  if (error) {
    return <main className="staff-access-gate">
      <h1>Unable to check access</h1>
      <p role="alert">{error}</p>
      <button type="button" onClick={() => window.location.reload()}>Try again</button>
    </main>;
  }
  if (!session?.authenticated) {
    return <main className="staff-access-gate" role="status"><p>Opening secure sign-in…</p></main>;
  }
  if (session.user?.role !== "admin") {
    return <main className="staff-access-gate">
      <h1>Staff access required</h1>
      <p>This account can view its member profile but is not approved for staff access.</p>
      <a className="staff-access-primary" href="/church-center/profile">Open my profile</a>
      <button type="button" onClick={signOut}>Sign out</button>
      {error && <p role="alert">{error}</p>}
    </main>;
  }
  return children;
}

function ManagementApp() {
  const [page, setPage] = useState("overview");
  const [peopleTab, setPeopleTab] = useState("people");
  const [personId, setPersonId] = useState(null);
  const [profileTab, setProfileTab] = useState("Profile");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("active");
  const [genderFilter, setGenderFilter] = useState("");
  const [personTypeFilter, setPersonTypeFilter] = useState("all");
  const [birthdayFilter, setBirthdayFilter] = useState("");
  const [anniversaryFilter, setAnniversaryFilter] = useState("");
  const [minAgeFilter, setMinAgeFilter] = useState("");
  const [maxAgeFilter, setMaxAgeFilter] = useState("");
  const [directoryStatusFilter, setDirectoryStatusFilter] = useState("");
  const [gradeFilter, setGradeFilter] = useState("");
  const [maritalStatusFilter, setMaritalStatusFilter] = useState("");
  const [membershipTypeFilter, setMembershipTypeFilter] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [openFilterSection, setOpenFilterSection] = useState("");
  const [dashboard, setDashboard] = useState(emptyDashboard);
  const [people, setPeople] = useState([]);
  const [householdPeople, setHouseholdPeople] = useState([]);
  const [households, setHouseholds] = useState([]);
  const [resources, setResources] = useState([]);
  const resourceRequestSequence = useRef(0);
  const [formDraft, setFormDraft] = useState(null);
  const [listDraft, setListDraft] = useState(null);
  const [person, setPerson] = useState(null);
  const [modal, setModal] = useState(null);
  const [formsSpamView, setFormsSpamView] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const activeFilterCount = [
    statusFilter !== "active",
    genderFilter,
    personTypeFilter !== "all",
    birthdayFilter,
    anniversaryFilter,
    minAgeFilter,
    maxAgeFilter,
    directoryStatusFilter,
    gradeFilter,
    maritalStatusFilter,
    membershipTypeFilter,
  ].filter(Boolean).length;
  const currentPeopleFilters = useMemo(() => ({
    status: statusFilter,
    search,
    gender: genderFilter,
    personType: personTypeFilter,
    birthday: birthdayFilter,
    anniversary: anniversaryFilter,
    min_age: minAgeFilter,
    max_age: maxAgeFilter,
    directory_status: directoryStatusFilter,
    grade: gradeFilter,
    marital_status: maritalStatusFilter,
    membership_type: membershipTypeFilter,
  }), [
    statusFilter,
    search,
    genderFilter,
    personTypeFilter,
    birthdayFilter,
    anniversaryFilter,
    minAgeFilter,
    maxAgeFilter,
    directoryStatusFilter,
    gradeFilter,
    maritalStatusFilter,
    membershipTypeFilter,
  ]);

  const refreshDashboard = useCallback(async () => {
    const data = await api("/dashboard");
    setDashboard(data);
  }, []);

  const refreshPeople = useCallback(async () => {
    const result = await api(`/people?${peopleQuery(currentPeopleFilters)}`);
    setPeople(result.people);
  }, [currentPeopleFilters]);

  const refreshHouseholds = useCallback(async () => {
    const result = await api(`/households?search=${encodeURIComponent(search)}`);
    setHouseholds(result);
  }, [search]);

  const clearPeopleFilters = () => {
    setStatusFilter("active");
    setGenderFilter("");
    setPersonTypeFilter("all");
    setBirthdayFilter("");
    setAnniversaryFilter("");
    setMinAgeFilter("");
    setMaxAgeFilter("");
    setDirectoryStatusFilter("");
    setGradeFilter("");
    setMaritalStatusFilter("");
    setMembershipTypeFilter("");
    setOpenFilterSection("");
  };

  useEffect(() => {
    let active = true;
    api("/dashboard").then((data) => active && setDashboard(data)).catch((reason) => active && setError(reason.message));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (page !== "people" || personId) return undefined;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        if (peopleTab === "households") {
          const result = await api(`/households?search=${encodeURIComponent(search)}`);
          if (active) setHouseholds(result);
        } else {
          const result = await api(`/people?${peopleQuery(currentPeopleFilters)}`);
          if (active) setPeople(result.people);
        }
      } catch (reason) {
        if (active) setError(reason.message);
      } finally {
        if (active) setLoading(false);
      }
    }, search ? 180 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [page, personId, peopleTab, currentPeopleFilters]);

  useEffect(() => {
    if (!personId) {
      setPerson(null);
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError("");
    api(`/people/${personId}`)
      .then((data) => active && setPerson(data))
      .catch((reason) => active && setError(reason.message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [personId]);

  useEffect(() => {
    if (!["lists", "forms", "workflows"].includes(page)) return undefined;
    let active = true;
    const requestId = ++resourceRequestSequence.current;
    const endpoint = page === "lists" ? "lists" : page;
    api(page === "forms" ? "/forms?status=all" : `/${endpoint}`)
      .then((data) => {
        if (active && requestId === resourceRequestSequence.current) setResources(data);
      })
      .catch((reason) => active && setError(reason.message));
    return () => { active = false; };
  }, [page]);

  useEffect(() => {
    if (modal?.type !== "household") return undefined;
    let active = true;
    api("/people?status=active")
      .then((result) => active && setHouseholdPeople(result.people))
      .catch((reason) => active && setError(reason.message));
    return () => { active = false; };
  }, [modal]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const showError = (reason) => setError(reason.message || "Something went wrong. Please try again.");
  async function refreshResources(endpoint) {
    const requestId = ++resourceRequestSequence.current;
    const data = await api(endpoint);
    if (requestId === resourceRequestSequence.current) setResources(data);
    return data;
  }

  const startNewForm = () => {
    setFormsSpamView(false);
    setFormDraft({
      name: "Untitled Form",
      description: "",
      category: "",
      active: true,
      archived: false,
      login_required: false,
      notify_submitter: false,
      allow_household_members: false,
      fields: [],
    });
  };
  async function duplicateForm(form) {
    setBusy(true);
    setError("");
    try {
      const formDetails = await api(`/forms/${form.id}`);
      setFormsSpamView(false);
      setFormDraft({
        ...formDetails,
        id: undefined,
        name: `${formDetails.name} (Copy)`,
        description: formDetails.description || "",
        category: formDetails.category || "",
        active: true,
        archived: false,
        fields: formDetails.fields.map((field) => ({
          ...field,
          id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          settings: { ...field.settings },
        })),
      });
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }
  function prepareChurchCenterPreview(draft, previewKey) {
    try {
      window.localStorage.setItem(`pms-church-center-preview-${previewKey}`, JSON.stringify(draft));
      setError("");
      return true;
    } catch (reason) {
      setError(`Unable to save a local preview: ${reason.message || "browser storage is unavailable."}`);
      return false;
    }
  }
  const startNewList = () => {
    setListDraft({ name: "Untitled list", rules: [], match_mode: "all", include_inactive: false });
  };
  const cancelListBuilder = () => setListDraft(null);
  const cancelFormBuilder = () => {
    if (!window.confirm("Discard this form draft?")) return;
    setFormDraft(null);
  };
  const deleteFormDraft = () => {
    if (!window.confirm("Delete this form draft?")) return;
    setFormDraft(null);
  };
  const goTo = (nextPage) => {
    if (formDraft && !window.confirm("Discard this form draft?")) return;
    if (listDraft && !window.confirm("Discard this list draft?")) return;
    setFormDraft(null);
    setListDraft(null);
    setPage(nextPage);
    setPersonId(null);
    setSearch("");
    setError("");
  };

  async function submitPerson(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    payload.is_child = form.get("is_child") === "on";
    for (const key of ["email", "phone", "birthdate", "anniversary", "gender", "membership_type", "marital_status", "city", "street_line_1"]) {
      if (!payload[key]) payload[key] = null;
    }
    setBusy(true);
    setError("");
    try {
      const result = modal?.person
        ? await api(`/people/${modal.person.id}`, { method: "PATCH", body: jsonBody(payload) })
        : await api("/people", { method: "POST", body: jsonBody(payload) });
      setPersonId(result.id);
      setProfileTab("Profile");
      setModal(null);
      setNotice(modal?.person ? "Profile updated" : "Person added");
      await refreshDashboard();
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function submitNote(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api(`/people/${personId}/notes`, {
        method: "POST",
        body: jsonBody({
          body: form.get("body"),
          category: form.get("category"),
          display_date: form.get("display_date") || null,
        }),
      });
      setModal(null);
      setNotice("Note saved");
      const updated = await api(`/people/${personId}`);
      setPerson(updated);
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function submitHousehold(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const memberIds = form.getAll("member_ids").map(Number);
    setBusy(true);
    setError("");
    try {
      await api("/households", { method: "POST", body: jsonBody({ name: form.get("name"), member_ids: memberIds }) });
      setModal(null);
      setNotice("Household created");
      await refreshHouseholds();
      await refreshDashboard();
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function submitResource(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    setBusy(true);
    setError("");
    try {
      await api(`/${page}`, { method: "POST", body: jsonBody(payload) });
      setModal(null);
      setNotice(`${page === "lists" ? "List" : page === "forms" ? "Form" : "Workflow"} created`);
      await refreshResources(page === "forms" ? "/forms?status=all" : `/${page}`);
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function saveListDraft(draft) {
    setBusy(true);
    setError("");
    try {
      await api("/lists", {
        method: "POST",
        body: jsonBody({
          name: draft.name.trim(),
          rules: draft.rules,
          match_mode: draft.match_mode,
          include_inactive: draft.include_inactive,
        }),
      });
      setListDraft(null);
      setNotice("List saved");
      await refreshResources("/lists");
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function saveFormDraft(draft) {
    setBusy(true);
    setError("");
    try {
      const created = await api("/forms", {
        method: "POST",
        body: jsonBody({
          name: draft.name.trim() || "Untitled Form",
          description: draft.description || null,
          category: draft.category || null,
          active: draft.active,
          archived: draft.archived,
          login_required: draft.login_required,
          notify_submitter: draft.notify_submitter,
          allow_household_members: draft.allow_household_members,
          fields: draft.fields.map(({ field_type, label, description, required, settings }) => ({
            field_type,
            label,
            description: description || null,
            required,
            settings,
          })),
        }),
      });
      resourceRequestSequence.current += 1;
      setResources((current) => [...current.filter((form) => form.id !== created.id), created].sort((a, b) => a.name.localeCompare(b.name)));
      setFormDraft(null);
      setNotice(draft.archived ? "Form archived" : "Form saved");
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function changeFormStatus(formId, status) {
    setBusy(true);
    setError("");
    try {
      await api(`/forms/${formId}/status`, { method: "PATCH", body: jsonBody({ status }) });
      await refreshResources("/forms?status=all");
      setNotice(`Form ${status === "deleted" ? "moved to recently deleted" : `set to ${status}`}`);
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function archivePerson() {
    if (!person) return;
    if (!window.confirm(`Set ${person.full_name} to inactive?`)) return;
    setBusy(true);
    try {
      await api(`/people/${person.id}`, { method: "DELETE" });
      setPersonId(null);
      setNotice("Profile set to inactive");
      await refreshDashboard();
      await refreshPeople();
    } catch (reason) {
      showError(reason);
    } finally {
      setBusy(false);
    }
  }

  const pageTitle = person ? person.full_name : navigation.find((item) => item.id === page)?.label;
  const pageSubtitle = useMemo(() => {
    if (person) return `${person.membership_type || "Person"} · ${person.status}`;
    if (page === "people") return peopleTab === "people" ? "Manage the people in your community." : "Keep families and household members together.";
    if (page === "overview") return "A quick look at your community.";
    if (page === "access") return "Invite and manage people who can use the staff app.";
    if (page === "stepstone") return "Open Stepstone House from your dashboard.";
    return page === "lists" ? "Build and save groups of people." : page === "forms" ? "Collect information from your community." : "Guide people through important next steps.";
  }, [page, peopleTab, person]);

  return (
    <div className={`app-shell${listDraft ? " list-builder-open" : ""}${page === "overview" ? " overview-open" : ""}${page === "lists" && !listDraft ? " lists-open" : ""}${page === "forms" && !formDraft ? " forms-open" : ""}${page === "stepstone" ? " portal-module-open" : ""}`}>
      <header className="topbar">
        <button className="brand" onClick={() => goTo("overview")} aria-label="Go to overview">
          <span className="brand-mark">✳</span><span>community<span className="brand-sub">PEOPLE</span></span>
        </button>
        <nav className="topnav" aria-label="Main navigation">
          {navigation.map((item) => (
            <button key={item.id} className={`nav-link${page === item.id ? " active" : ""}`} onClick={() => goTo(item.id)}>
              <span className="nav-glyph">{item.glyph}</span>{item.label}
            </button>
          ))}
        </nav>
        <div className="topbar-actions">
          <button className="search-shortcut" aria-label="Focus search" onClick={() => document.querySelector(".search-input")?.focus()}>⌕</button>
          <span className="organization-pill">{dashboard.organization || "Organization"} <span>⌄</span></span>
          <Avatar name="" small />
        </div>
      </header>

      <main className={`main-panel${listDraft ? " main-panel-list-builder" : ""}${page === "overview" ? " main-panel-overview" : ""}${page === "lists" && !listDraft ? " main-panel-lists" : ""}${page === "forms" && !formDraft ? " main-panel-forms" : ""}`}>
        {!formDraft && !listDraft && page !== "workflows" && page !== "lists" && page !== "forms" && <div className={`page-heading${page === "overview" ? " overview-page-heading" : ""}`}>
          <div>
            {person && <button className="back-link" onClick={() => setPersonId(null)}>← Back to people</button>}
            <h1>{pageTitle}</h1>
            {page !== "overview" && <p>{pageSubtitle}</p>}
          </div>
          {page === "people" && !person && peopleTab === "people" && (
            <div className="heading-actions">
              <a className="button button-outline" href={`${API_BASE_URL}/people/export.csv`} download>↓ Export</a>
              <button className="button button-primary" onClick={() => setModal({ type: "person" })}>＋ Add person</button>
            </div>
          )}
          {page === "people" && !person && peopleTab === "households" && (
            <button className="button button-primary" onClick={() => setModal({ type: "household" })}>＋ New household</button>
          )}
          {page === "forms" && (
            <div className="heading-actions">
              <button className="button button-outline" onClick={() => setFormsSpamView(true)}>Spam submissions</button>
              <button className="button button-primary" onClick={startNewForm}>＋ New form</button>
            </div>
          )}
        </div>}

        {error && <div className="alert" role="alert"><span>!</span>{error}<button onClick={() => setError("")}>×</button></div>}
        {loading && <div className="loading-bar" aria-label="Loading" />}

        {page === "stepstone" && <section className="stepstone-portal-card">
          <img className="stepstone-portal-logo" src="/stepstone-house-logo.png" alt="Stepstone House" />
          <p>Open the Stepstone House staff portal to manage residents, houses, beds, fees, and your team.</p>
          {stepstonePortalUrl
            ? <a className="button button-primary" href={stepstonePortalUrl} target="_blank" rel="noopener noreferrer">Open Stepstone House</a>
            : <p className="stepstone-portal-error" role="alert">Stepstone House is not configured. Set <code>VITE_STEPSTONE_PORTAL_URL</code> and restart the frontend.</p>}
        </section>}
        {page === "overview" && <Overview dashboard={dashboard} onPerson={(id) => { setPage("people"); setPersonId(id); }} onAddPerson={() => { setPage("people"); setPersonId(null); setModal({ type: "person" }); }} onHouseholds={() => { setPage("people"); setPersonId(null); setPeopleTab("households"); }} onWorkflows={() => goTo("workflows")} />}
        {page === "people" && !person && (
          <section className="directory-panel">
            <div className="tabs">
              <button className={peopleTab === "people" ? "tab active" : "tab"} onClick={() => { setPeopleTab("people"); setSearch(""); }}>People <span>{dashboard.people_count}</span></button>
              <button className={peopleTab === "households" ? "tab active" : "tab"} onClick={() => { setPeopleTab("households"); setSearch(""); }}>Households <span>{dashboard.household_count}</span></button>
            </div>
            <div className={`directory-body${filtersOpen && peopleTab === "people" ? " with-filters" : ""}`}>
              {peopleTab === "people" && filtersOpen && (
                <aside className="filter-sidebar" id="people-filter-panel" aria-label="People filters">
                  <div className="filter-sidebar-heading"><h2>Filter</h2><button className="filter-collapse" aria-label="Close filters" onClick={() => setFiltersOpen(false)}>‹</button></div>
                  <div className="filter-sidebar-actions"><span>{activeFilterCount ? `${activeFilterCount} applied` : "Filter people"}</span><button className="text-button" onClick={clearPeopleFilters}>Clear</button></div>
                  <FilterAccordion title="Adult/Child" open={openFilterSection === "personType"} onToggle={() => setOpenFilterSection(openFilterSection === "personType" ? "" : "personType")}>
                    <label className="filter-field">Person type<select className="select-control" value={personTypeFilter} onChange={(event) => setPersonTypeFilter(event.target.value)}><option value="all">Adults and children</option><option value="adult">Adults</option><option value="child">Children</option></select></label>
                  </FilterAccordion>
                  <FilterAccordion title="Anniversary" open={openFilterSection === "anniversary"} onToggle={() => setOpenFilterSection(openFilterSection === "anniversary" ? "" : "anniversary")}>
                    <label className="filter-field">Anniversary date<input className="filter-input" type="date" value={anniversaryFilter} onChange={(event) => setAnniversaryFilter(event.target.value)} /></label>
                  </FilterAccordion>
                  <FilterAccordion title="Age" open={openFilterSection === "age"} onToggle={() => setOpenFilterSection(openFilterSection === "age" ? "" : "age")}>
                    <div className="age-range">
                      <label className="filter-field">At least<input className="filter-input" type="number" min="0" max="130" value={minAgeFilter} onChange={(event) => setMinAgeFilter(event.target.value)} /></label>
                      <label className="filter-field">At most<input className="filter-input" type="number" min="0" max="130" value={maxAgeFilter} onChange={(event) => setMaxAgeFilter(event.target.value)} /></label>
                    </div>
                  </FilterAccordion>
                  <FilterAccordion title="Birthday" open={openFilterSection === "birthday"} onToggle={() => setOpenFilterSection(openFilterSection === "birthday" ? "" : "birthday")}>
                    <label className="filter-field">Birthday date<input className="filter-input" type="date" value={birthdayFilter} onChange={(event) => setBirthdayFilter(event.target.value)} /></label>
                  </FilterAccordion>
                  <FilterAccordion title="Profile status" open={openFilterSection === "profileStatus"} onToggle={() => setOpenFilterSection(openFilterSection === "profileStatus" ? "" : "profileStatus")}>
                    <label className="filter-field">Profile status<select className="select-control" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All profiles</option></select></label>
                  </FilterAccordion>
                  <FilterAccordion title="Directory Status" open={openFilterSection === "directoryStatus"} onToggle={() => setOpenFilterSection(openFilterSection === "directoryStatus" ? "" : "directoryStatus")}>
                    <label className="filter-field">Directory status<input className="filter-input" value={directoryStatusFilter} onChange={(event) => setDirectoryStatusFilter(event.target.value)} placeholder="Any directory status" /></label>
                  </FilterAccordion>
                  <FilterAccordion title="Gender" open={openFilterSection === "gender"} onToggle={() => setOpenFilterSection(openFilterSection === "gender" ? "" : "gender")}>
                    <label className="filter-field">Gender<select className="select-control" value={genderFilter} onChange={(event) => setGenderFilter(event.target.value)}><option value="">Any gender</option><option>Female</option><option>Male</option><option>Non-binary</option><option>Prefer not to say</option></select></label>
                  </FilterAccordion>
                  <FilterAccordion title="Grade" open={openFilterSection === "grade"} onToggle={() => setOpenFilterSection(openFilterSection === "grade" ? "" : "grade")}>
                    <label className="filter-field">Grade<input className="filter-input" type="number" min="0" max="20" value={gradeFilter} onChange={(event) => setGradeFilter(event.target.value)} placeholder="Any grade" /></label>
                  </FilterAccordion>
                  <FilterAccordion title="Marital status" open={openFilterSection === "maritalStatus"} onToggle={() => setOpenFilterSection(openFilterSection === "maritalStatus" ? "" : "maritalStatus")}>
                    <label className="filter-field">Marital status<select className="select-control" value={maritalStatusFilter} onChange={(event) => setMaritalStatusFilter(event.target.value)}><option value="">Any status</option><option>Single</option><option>Married</option><option>Widowed</option><option>Divorced</option></select></label>
                  </FilterAccordion>
                  <FilterAccordion title="Membership type" open={openFilterSection === "membershipType"} onToggle={() => setOpenFilterSection(openFilterSection === "membershipType" ? "" : "membershipType")}>
                    <label className="filter-field">Membership type<select className="select-control" value={membershipTypeFilter} onChange={(event) => setMembershipTypeFilter(event.target.value)}><option value="">Any type</option><option>Member</option><option>Visitor</option><option>Regular attender</option></select></label>
                  </FilterAccordion>
                </aside>
              )}
              <div className="directory-results">
                <div className="directory-tools">
                  {peopleTab === "people" && !filtersOpen && <button className={`filter-button${activeFilterCount ? " active" : ""}`} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}><span aria-hidden="true">☷</span> Filter{activeFilterCount > 0 && <span className="filter-count">{activeFilterCount}</span>}</button>}
                  <label className="search-box"><span>⌕</span><input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={peopleTab === "people" ? "Search by name, email, phone or address" : "Search households by name"} /></label>
                </div>
                {peopleTab === "people" ? (
                  <>
                    <div className="directory-count">{people.length} {people.length === 1 ? "person" : "people"}</div>
                    <PeopleTable people={people} onPerson={(id) => { setProfileTab("Profile"); setPersonId(id); }} />
                    {!loading && people.length === 0 && <EmptyState title="No people found" description={search || activeFilterCount ? "Try adjusting your filters or search." : "Add your first person to get started."} action={!search && !activeFilterCount ? <button className="button button-primary" onClick={() => setModal({ type: "person" })}>Add a person</button> : null} />}
                  </>
                ) : (
                  <>
                    <HouseholdGrid households={households} />
                    {!loading && households.length === 0 && <EmptyState title="No households yet" description="Create a household to keep family profiles connected." action={<button className="button button-primary" onClick={() => setModal({ type: "household" })}>Create household</button>} />}
                  </>
                )}
              </div>
            </div>
          </section>
        )}
        {page === "people" && person && <PersonProfile person={person} activeTab={profileTab} onTab={setProfileTab} onEdit={() => setModal({ type: "person", person })} onAddNote={() => setModal({ type: "note" })} onArchive={archivePerson} busy={busy} />}
        {page === "access" && <StaffAccessPage />}
        {page === "forms" && (formDraft
          ? <FormBuilder draft={formDraft} onChange={setFormDraft} onSave={saveFormDraft} onCancel={cancelFormBuilder} onDelete={deleteFormDraft} onPreparePreview={prepareChurchCenterPreview} busy={busy} />
          : <FormsPage forms={resources} spamView={formsSpamView} onSpamView={setFormsSpamView} onNewForm={startNewForm} onDuplicateForm={duplicateForm} onStatusChange={changeFormStatus} />)}
        {page === "lists" && (listDraft
          ? <ListBuilder draft={listDraft} onChange={setListDraft} onSave={saveListDraft} onCancel={cancelListBuilder} busy={busy} />
          : <ListsPage resources={resources} onNewList={startNewList} />)}
        {page === "workflows" && <WorkflowsPage resources={resources} onNewWorkflow={() => setModal({ type: "resource" })} />}
      </main>
      {!formDraft && !listDraft && page !== "lists" && page !== "forms" && page !== "stepstone" && <footer className={`footer${page === "overview" ? " overview-footer" : ""}`}><span>{dashboard.organization || "Organization"} People</span><span>People care starts with knowing names.</span></footer>}

      {modal?.type === "person" && <PersonModal person={modal.person} onClose={() => setModal(null)} onSubmit={submitPerson} busy={busy} />}
      {modal?.type === "note" && <NoteModal onClose={() => setModal(null)} onSubmit={submitNote} busy={busy} />}
      {modal?.type === "household" && <HouseholdModal people={householdPeople} onClose={() => setModal(null)} onSubmit={submitHousehold} busy={busy} />}
      {modal?.type === "resource" && <ResourceModal page={page} onClose={() => setModal(null)} onSubmit={submitResource} busy={busy} />}
      {notice && <div className="toast" role="status">✓ {notice}</div>}
    </div>
  );
}

function StaffAccessPage() {
  const [admins, setAdmins] = useState([]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showInitialPassword, setShowInitialPassword] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState(null);
  const [editedPassword, setEditedPassword] = useState("");
  const [showEditedPassword, setShowEditedPassword] = useState(false);
  const [loadingAdmins, setLoadingAdmins] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refreshAdmins = useCallback(async () => {
    const result = await api("/admins");
    if (!Array.isArray(result)) throw new Error("The administrator list response was invalid.");
    setAdmins(result);
  }, []);

  useEffect(() => {
    let active = true;
    api("/admins")
      .then((result) => {
        if (!Array.isArray(result)) throw new Error("The administrator list response was invalid.");
        if (active) setAdmins(result);
      })
      .catch((reason) => { if (active) setError(reason.message); })
      .finally(() => { if (active) setLoadingAdmins(false); });
    return () => { active = false; };
  }, []);

  async function addAdmin(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api("/admins", {
        method: "POST",
        body: jsonBody({ email, password: password || null }),
      });
      setEmail("");
      setPassword("");
      await refreshAdmins();
      setNotice(password
        ? `${created.email} now has staff access and an initial password. Share it securely; they can reset it using the link below.`
        : `${created.email} now has staff access. Send them a password setup link below.`);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendSetupLink(adminEmail) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api("/auth/email/request", {
        method: "POST",
        body: jsonBody({ email: adminEmail }),
      });
      setNotice(result.delivery_mode === "console"
        ? `The password setup/reset link for ${adminEmail} was printed in the backend terminal.`
        : `A password setup/reset link was sent to ${adminEmail}. It expires in 10 minutes.`);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeAdmin(admin) {
    if (!window.confirm(`Remove staff access for ${admin.email}?`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(`/admins/${admin.id}`, { method: "DELETE" });
      await refreshAdmins();
      setNotice(`Staff access was removed for ${admin.email}.`);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveAdminPassword(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(`/admins/${editingAdmin.id}/password`, {
        method: "PATCH",
        body: jsonBody({ password: editedPassword }),
      });
      setNotice(`Password updated for ${editingAdmin.email}.`);
      setEditingAdmin(null);
      setEditedPassword("");
      setShowEditedPassword(false);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="staff-access-page">
      {error && <div className="alert" role="alert"><span>!</span>{error}<button type="button" onClick={() => setError("")}>×</button></div>}
      {notice && <div className="staff-access-notice" role="status">{notice}</div>}
      <div className="card staff-access-card">
        <h2>Add a staff administrator</h2>
        <p>Set an initial password here, or leave it blank so they can choose one from an email link. To reset a password later, send them another link below.</p>
        <form className="staff-admin-form" onSubmit={addAdmin}>
          <label>Email address
            <input
              id="staff-admin-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@example.com"
              required
            />
          </label>
          <PasswordField
            id="staff-admin-password"
            label="Initial password (optional)"
            value={password}
            onChange={setPassword}
            visible={showInitialPassword}
            onToggle={() => setShowInitialPassword((visible) => !visible)}
            placeholder="At least 10 characters"
          />
          <button className="button button-primary" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Add administrator"}
          </button>
        </form>
      </div>
      {editingAdmin && <div className="card staff-access-card">
        <h2>Set a new password for {editingAdmin.email}</h2>
        <p>Saved passwords can’t be displayed. Choose a new password here; it will be stored as a hash.</p>
        <form className="staff-admin-form" onSubmit={saveAdminPassword}>
          <PasswordField
            id="staff-admin-password-edit"
            label="New password"
            value={editedPassword}
            onChange={setEditedPassword}
            visible={showEditedPassword}
            onToggle={() => setShowEditedPassword((visible) => !visible)}
            placeholder="At least 10 characters"
            required
          />
          <button className="button button-primary" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save password"}
          </button>
          <button className="button button-outline" type="button" disabled={busy} onClick={() => { setEditingAdmin(null); setEditedPassword(""); }}>
            Cancel
          </button>
        </form>
      </div>}
      <div className="directory-panel staff-admin-list">
        <div className="directory-count">{admins.length} {admins.length === 1 ? "administrator" : "administrators"}</div>
        {loadingAdmins
          ? <div className="empty-state"><p>Loading administrator access…</p></div>
          : admins.length === 0
            ? <div className="empty-state"><h3>No administrators found</h3><p>Add an administrator above to grant access to the staff app.</p></div>
            : <div className="table-scroll">
              <table className="staff-admin-table">
                <thead><tr><th>Email</th><th>Managed in</th><th>Account setup</th><th>Password</th><th>Access</th></tr></thead>
                <tbody>
                  {admins.map((admin) => (
                    <tr key={`${admin.source}-${admin.id || admin.email}`}>
                      <td>{admin.email}</td>
                      <td>{admin.source === "dashboard" ? "Dashboard" : "Server environment"}</td>
                      <td><button className="button button-outline" type="button" disabled={busy} onClick={() => sendSetupLink(admin.email)}>Send set/reset link</button></td>
                      <td>{admin.source === "dashboard"
                        ? <button className="button button-outline" type="button" disabled={busy} onClick={() => { setEditingAdmin(admin); setEditedPassword(""); setShowEditedPassword(false); }}>Edit password</button>
                        : <span className="staff-admin-locked">Use reset link</span>}</td>
                      <td>{admin.source === "dashboard"
                        ? <button className="button button-quiet staff-admin-remove" type="button" disabled={busy} onClick={() => removeAdmin(admin)}>Remove</button>
                        : <span className="staff-admin-locked">Manage on server</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}
      </div>
      <p className="staff-access-help">For security, saved passwords can’t be revealed. The Show button only displays a password while you enter it. Use <strong>Edit password</strong> to replace one, or send a set/reset link. Server-environment administrators can only be changed on the server.</p>
    </section>
  );
}

function PasswordField({ id, label, value, onChange, visible, onToggle, placeholder, required = false }) {
  return (
    <label className="staff-password-field" htmlFor={id}>
      {label}
      <span className="staff-password-input-wrap">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          minLength={10}
          maxLength={128}
          required={required}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
        />
        <button type="button" onClick={onToggle} aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}>
          {visible ? "Hide" : "Show"}
        </button>
      </span>
    </label>
  );
}

function Overview({ dashboard, onPerson, onAddPerson, onWorkflows }) {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [workflows, setWorkflows] = useState([]);
  const [workflowsLoading, setWorkflowsLoading] = useState(true);
  const [workflowsError, setWorkflowsError] = useState("");

  useEffect(() => {
    let active = true;
    api("/workflows")
      .then((items) => {
        if (!Array.isArray(items)) throw new Error("The workflows response was invalid.");
        if (active) setWorkflows(items);
      })
      .catch((reason) => { if (active) setWorkflowsError(reason.message); })
      .finally(() => { if (active) setWorkflowsLoading(false); });
    return () => { active = false; };
  }, []);

  const tabs = [
    { id: "dashboard", label: "Dashboard" },
    { id: "profile-notes", label: "Profile notes" },
    { id: "configuration", label: "Configuration" },
  ];
  const ageBandLabels = ["0-3", "4-11", "12-18", "19-25", "26-35", "36-50", "51-64", "65+"];
  const ageGroups = dashboard.age_groups?.length
    ? dashboard.age_groups
    : ageBandLabels.map((label) => ({ label, counts: {} }));
  const genderLabels = [...new Set([
    ...dashboard.gender_counts.map((item) => item.label || "Unassigned"),
    ...ageGroups.flatMap((group) => Object.keys(group.counts || {})),
  ])].sort((first, second) => {
    const priority = (label) => label === "Female" ? 0 : label === "Male" ? 1 : label === "Unassigned" ? 2 : 3;
    return priority(first) - priority(second) || first.localeCompare(second);
  });
  const largestAgeGroup = Math.max(0, ...ageGroups.map((group) =>
    Object.values(group.counts || {}).reduce((total, count) => total + count, 0),
  ));
  const tickStep = Math.max(2, Math.ceil(largestAgeGroup / 6 / 2) * 2);
  const axisMaximum = Math.max(tickStep, Math.ceil(largestAgeGroup / tickStep) * tickStep);
  const chartTicks = Array.from({ length: axisMaximum / tickStep + 1 }, (_, index) => index * tickStep);
  const chart = { left: 36, right: 850, top: 10, bottom: 220 };
  const plotHeight = chart.bottom - chart.top;
  const plotWidth = chart.right - chart.left;
  const slotWidth = plotWidth / ageGroups.length;
  const barWidth = Math.min(42, slotWidth * 0.48);
  const membershipTotal = dashboard.membership_counts.reduce((total, item) => total + item.count, 0);
  let membershipOffset = 0;
  const membershipGradient = membershipTotal
    ? `conic-gradient(${dashboard.membership_counts.map((item, index) => {
      const start = membershipOffset / membershipTotal * 100;
      membershipOffset += item.count;
      const end = membershipOffset / membershipTotal * 100;
      return `${membershipColor(index)} ${start}% ${end}%`;
    }).join(", ")})`
    : "conic-gradient(#e9eef3 0 100%)";

  return (
    <div className="overview">
      <nav className="overview-tabs" role="tablist" aria-label="Overview sections">
        {tabs.map((tab) => (
          <button
            type="button"
            className={`overview-tab${activeTab === tab.id ? " active" : ""}`}
            role="tab"
            aria-selected={activeTab === tab.id}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}{tab.id === "configuration" && <span aria-hidden="true">⚙</span>}
          </button>
        ))}
      </nav>

      {activeTab === "dashboard" ? (
        <div className="overview-dashboard">
          <div className="overview-top-grid">
            <section className="overview-widget-section">
              <h2>Demographics</h2>
              <div className="overview-widget demographics-widget">
                <svg className="age-chart" viewBox="0 0 860 258" role="img" aria-labelledby="age-chart-title">
                  <title id="age-chart-title">People by age group and gender</title>
                  {chartTicks.map((tick) => {
                    const y = chart.bottom - tick / axisMaximum * plotHeight;
                    return <g key={tick}>
                      <line className="age-chart-grid" x1={chart.left} x2={chart.right} y1={y} y2={y} />
                      <text className="age-chart-tick" x={25} y={y + 3} textAnchor="end">{tick}</text>
                    </g>;
                  })}
                  {ageGroups.map((group, groupIndex) => {
                    const entries = Object.entries(group.counts || {});
                    let stackedCount = 0;
                    const x = chart.left + slotWidth * groupIndex + (slotWidth - barWidth) / 2;
                    return <g key={group.label}>
                      {entries.map(([gender, count]) => {
                        const height = count / axisMaximum * plotHeight;
                        const y = chart.bottom - (stackedCount + count) / axisMaximum * plotHeight;
                        stackedCount += count;
                        return <rect
                          key={gender}
                          x={x}
                          y={y}
                          width={barWidth}
                          height={height}
                          fill={genderColor(gender)}
                        >
                          <title>{`${group.label} · ${gender}: ${count}`}</title>
                        </rect>;
                      })}
                      <text className="age-chart-label" x={x + barWidth / 2} y={chart.bottom + 18} textAnchor="middle">{group.label}</text>
                    </g>;
                  })}
                </svg>
                <div className="overview-legend demographics-legend">
                  {genderLabels.map((label) => {
                    const total = dashboard.gender_counts.find((item) => (item.label || "Unassigned") === label)?.count || 0;
                    return <span key={label}><i style={{ backgroundColor: genderColor(label) }} />{label}: {total}</span>;
                  })}
                </div>
              </div>
            </section>

            <section className="overview-widget-section">
              <h2>Membership types</h2>
              <div className="overview-widget membership-widget">
                <div className="membership-donut-wrap">
                  <div className="membership-donut" style={{ background: membershipGradient }}>
                    <div className="membership-donut-hole" aria-hidden="true">
                      <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.2" /><path d="M5.5 20v-1.6a6.5 6.5 0 0 1 13 0V20z" /></svg>
                    </div>
                  </div>
                  <span className="membership-total-label">Total: {membershipTotal}</span>
                </div>
                <div className="overview-legend membership-legend">
                  {dashboard.membership_counts.map((item, index) => (
                    <span key={item.label}><i style={{ backgroundColor: membershipColor(index) }} />{item.label}</span>
                  ))}
                </div>
              </div>
            </section>
          </div>

          <div className="overview-bottom-grid">
            <section className="overview-widget-section">
              <h2>Recently created profiles</h2>
              <div className="overview-widget recent-profiles-widget">
                <div className="recent-profiles-list">
                  {dashboard.recent_people.length ? dashboard.recent_people.map((item) => (
                    <button className="overview-profile-row" key={item.id} onClick={() => onPerson(item.id)}>
                      <Avatar name={item.full_name} small />
                      <span className="overview-profile-name">{item.full_name}<small>{item.membership_type || "Profile created"}</small></span>
                      <time className="overview-profile-date" dateTime={item.created_at || ""}>{formatRelativeDate(item.created_at)}</time>
                    </button>
                  )) : <div className="overview-empty-copy">No profiles created yet.</div>}
                </div>
                <div className="overview-widget-footer">
                  <button className="overview-view-link" onClick={() => onPerson(null)}>See more <span>→</span></button>
                  <button className="overview-new-profile" onClick={onAddPerson}><span aria-hidden="true">+</span>New profile</button>
                </div>
              </div>
            </section>

            <section className="overview-widget-section">
              <h2>My workflow cards</h2>
              <div className="overview-widget workflow-cards-widget">
                {workflowsLoading ? <p className="overview-widget-message">Loading workflows…</p>
                  : workflowsError ? <p className="overview-widget-message is-error">Could not load workflows: {workflowsError}</p>
                    : workflows.length ? <div className="overview-workflow-list">
                      {workflows.slice(0, 4).map((workflow) => (
                        <button className="overview-workflow-row" key={workflow.id} onClick={onWorkflows}>
                          <span className="overview-workflow-icon" aria-hidden="true">▤</span>
                          <span><b>{workflow.name}</b><small>{workflow.category || "Workflow"}</small></span>
                          <span className="overview-row-arrow">›</span>
                        </button>
                      ))}
                    </div> : <div className="overview-empty-state">
                      <span className="overview-empty-illustration workflow-art" aria-hidden="true">
                        <svg viewBox="0 0 64 72">
                          <path d="M17 7h21l13 13v43a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3Z" fill="white" />
                          <path d="M38 7v12a2 2 0 0 0 2 2h11" fill="#dce8ee" />
                          <circle cx="25" cy="33" r="7" fill="#e7f2f7" />
                          <circle cx="25" cy="31" r="2.5" fill="#f3c95d" />
                          <path d="M21 37a4 4 0 0 1 8 0" fill="#4ca7df" />
                          <rect x="34" y="31" width="12" height="4" rx="2" fill="#4ca7df" />
                          <circle cx="25" cy="49" r="7" fill="#e7f2f7" />
                          <circle cx="25" cy="47" r="2.5" fill="#f3c95d" />
                          <path d="M21 53a4 4 0 0 1 8 0" fill="#4ca7df" />
                          <rect x="34" y="47" width="12" height="4" rx="2" fill="#4ca7df" />
                        </svg>
                      </span>
                      <strong>No workflows</strong>
                      <p>Workflows help you keep track of the important processes in your church.</p>
                    </div>}
                <div className="overview-widget-footer">
                  <button className="overview-view-link" onClick={onWorkflows}>View all workflows <span>→</span></button>
                </div>
              </div>
            </section>

            <section className="overview-widget-section">
              <h2>Potential duplicates</h2>
              <div className="overview-widget duplicates-widget">
                <div className="overview-duplicate-content">
                  {dashboard.potential_duplicate_count > 0 ? (
                  <div className="overview-empty-state has-duplicates">
                    <span className="duplicate-count">{dashboard.potential_duplicate_count}</span>
                    <strong>Potential duplicate groups</strong>
                    <p>Some profiles share the same first and last name.</p>
                  </div>
                  ) : <div className="overview-empty-state">
                    <span className="overview-empty-illustration duplicate-art" aria-hidden="true">
                      <svg viewBox="0 0 88 54">
                        <circle cx="32" cy="27" r="22" fill="#45a7e8" />
                        <circle cx="56" cy="27" r="22" fill="white" />
                        <circle cx="32" cy="21" r="7" fill="#ffd05d" />
                        <path d="M20 39a12 12 0 0 1 24 0" fill="#e9f4f9" />
                        <circle cx="56" cy="21" r="7" fill="#ffd05d" />
                        <path d="M44 39a12 12 0 0 1 24 0" fill="#45a7e8" />
                      </svg>
                    </span>
                    <strong>No potential duplicates</strong>
                    <p>We don’t see any suspiciously similar profiles.</p>
                  </div>}
                </div>
                <div className="overview-widget-footer">
                  <button className="overview-view-link" onClick={() => onPerson(null)}>View duplicates <span>→</span></button>
                </div>
              </div>
            </section>
          </div>
        </div>
      ) : (
        <section className="overview-tab-placeholder" role="tabpanel">
          <h2>{activeTab === "profile-notes" ? "Profile notes" : "Configuration"}</h2>
          <p>{activeTab === "profile-notes"
            ? "Open a person’s profile to view and manage their notes."
            : "There are no overview settings to configure yet."}</p>
          {activeTab === "profile-notes" && <button className="overview-view-link" onClick={() => onPerson(null)}>Open people <span>→</span></button>}
        </section>
      )}
      <aside className="overview-utility-rail" aria-hidden="true">
        <span>?</span><span>♧</span><span>▣</span><span>▢</span><span>✣</span>
      </aside>
    </div>
  );
}

function genderColor(label) {
  if (label === "Female") return "#5db8e4";
  if (label === "Male") return "#f8c638";
  if (label === "Unassigned" || label === "Unspecified") return "#49cfb5";
  return "#9a8bdf";
}

function membershipColor(index) {
  return ["#5db8e4", "#49cfb5", "#f8c638", "#a18edb", "#ed927d"][index % 5];
}

function PeopleTable({ people, onPerson }) {
  if (!people.length) return null;
  return (
    <div className="table-scroll">
      <table className="people-table" aria-label="People directory">
        <thead><tr><th>PHOTO</th><th>FIRST NAME</th><th>LAST NAME</th><th>PRIMARY EMAIL</th><th>PRIMARY PHONE</th><th>PRIMARY ADDRESS</th><th>GENDER</th><th>PROFILE CREATED AT</th><th>PROFILE UPDATED AT</th></tr></thead>
        <tbody>{people.map((item) => (
          <tr key={item.id} onClick={() => onPerson(item.id)} tabIndex={0} onKeyDown={(event) => event.key === "Enter" && onPerson(item.id)}>
            <td><Avatar name={item.full_name} small /></td>
            <td>{item.first_name}</td>
            <td>{item.last_name}</td>
            <td>{item.email || <span className="muted">Not provided</span>}</td>
            <td>{item.phone || <span className="muted">Not provided</span>}</td>
            <td>{item.address || <span className="muted">—</span>}</td>
            <td>{item.gender || <span className="muted">—</span>}</td>
            <td>{formatDateTime(item.created_at)}</td>
            <td>{formatDateTime(item.updated_at)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function FilterAccordion({ title, open, onToggle, children }) {
  return (
    <section className={`filter-accordion${open ? " expanded" : ""}`}>
      <button type="button" aria-expanded={open} onClick={onToggle}>
        <span>{title}</span><span className="accordion-chevron">{open ? "⌃" : "⌄"}</span>
      </button>
      {open && <div className="filter-accordion-content">{children}</div>}
    </section>
  );
}

function HouseholdGrid({ households }) {
  if (!households.length) return null;
  return <div className="household-grid">{households.map((household) => <article className="household-card" key={household.id}><div className="household-card-heading"><span className="household-icon">⌂</span><span className="member-count">{household.members.length} {household.members.length === 1 ? "member" : "members"}</span></div><h3>{household.name}</h3><div className="household-members">{household.members.slice(0, 4).map((member) => <div className="household-member" key={member.id}><Avatar name={member.full_name} small /><span>{member.full_name}<small>{member.role || "Member"}</small></span></div>)}</div></article>)}</div>;
}

function PersonProfile({ person, activeTab, onTab, onEdit, onAddNote, onArchive, busy }) {
  const tabs = ["Profile", "Activity", "Communication", "Workflows", "Notes", "Forms"];
  return (
    <section className="profile-layout">
      <div className="profile-hero">
        <Avatar name={person.full_name} />
        <div className="profile-name"><h2>{person.full_name}</h2><div className="profile-tags"><span className={`status-pill ${person.status}`}>{person.status}</span>{person.membership_type && <span className="soft-badge">{person.membership_type}</span>}{person.is_child && <span className="soft-badge">Child</span>}</div></div>
        <div className="profile-actions"><button className="button button-outline" onClick={onEdit}>✎ Edit profile</button><button className="button button-more" onClick={onArchive} disabled={busy}>•••</button></div>
      </div>
      <div className="profile-body">
        <aside className="profile-nav">{tabs.map((tab) => <button key={tab} className={activeTab === tab ? "profile-nav-item active" : "profile-nav-item"} onClick={() => onTab(tab)}><span>{({ Profile: "♧", Activity: "◷", Communication: "▱", Workflows: "⇢", Notes: "▤", Forms: "▧" })[tab]}</span>{tab}{tab === "Notes" && person.notes.length > 0 && <em>{person.notes.length}</em>}</button>)}</aside>
        <div className="profile-content">
          {activeTab === "Profile" && <ProfileDetails person={person} onEdit={onEdit} />}
          {activeTab === "Notes" && <NotesPanel person={person} onAddNote={onAddNote} />}
          {activeTab === "Activity" && <EmptyState title="No activity yet" description="Changes and interactions for this profile will appear here." />}
          {activeTab === "Communication" && <EmptyState title="No messages yet" description="Messages sent to or received from this person will appear here." />}
          {activeTab === "Workflows" && <EmptyState title="No workflow cards" description="This person is not currently in a workflow." />}
          {activeTab === "Forms" && <EmptyState title="No form submissions" description="Submitted forms for this person will appear here." />}
        </div>
      </div>
    </section>
  );
}

function ProfileDetails({ person, onEdit }) {
  const home = person.addresses.find((address) => address.is_primary) || person.addresses[0];
  return (
    <div className="profile-grid">
      <section className="card detail-card">
        <div className="detail-heading"><h3>Contact information</h3><button className="icon-button subtle" onClick={onEdit} aria-label="Edit contact information">✎</button></div>
        <div className="contact-lines">
          <ContactLine icon="✉" label="Email">{person.email || <span className="muted">No email added</span>}</ContactLine>
          <ContactLine icon="⌕" label="Phone">{person.phone || <span className="muted">No phone added</span>}</ContactLine>
          <ContactLine icon="⌖" label="Address">{home ? [home.street_line_1, home.city, home.state, home.zip].filter(Boolean).join(", ") : <span className="muted">No address added</span>}</ContactLine>
        </div>
        <div className="detail-heading personal-heading"><h3>Personal information</h3><button className="text-button" onClick={onEdit}>Edit</button></div>
        <div className="personal-grid">
          <div><small>GENDER</small><span>{person.gender || "Not specified"}</span></div>
          <div><small>BIRTHDAY</small><span>{person.birthdate ? formatDate(person.birthdate) : "Not provided"}</span></div>
          <div><small>MARITAL STATUS</small><span>{person.marital_status || "Not specified"}</span></div>
          <div><small>ANNIVERSARY</small><span>{person.anniversary ? formatDate(person.anniversary) : "Not provided"}</span></div>
        </div>
      </section>
      <section className="card household-detail">
        <div className="detail-heading"><h3>Household</h3><span className="round-icon">⌂</span></div>
        {person.households.length ? person.households.map((household) => <div className="household-link" key={household.id}><span className="household-icon">⌂</span><div><b>{household.name}</b><small>{household.role || "Member"}</small></div></div>) : <div className="empty-household"><span className="household-illustration">⌂</span><b>Not in a household yet</b><p>Add this person to a household to connect their family profiles.</p></div>}
      </section>
      <section className="card social-detail"><div className="detail-heading"><h3>Profile details</h3></div><div className="personal-grid"><div><small>MEMBERSHIP</small><span>{person.membership_type || "Unassigned"}</span></div><div><small>PROFILE STATUS</small><span className={`status-pill ${person.status}`}>{person.status}</span></div><div><small>PROFILE CREATED</small><span>{formatDate(person.created_at)}</span></div><div><small>GRADE</small><span>{person.grade ?? "—"}</span></div></div></section>
    </div>
  );
}

function ContactLine({ icon, label, children }) {
  return <div className="contact-line"><span className="contact-icon">{icon}</span><small>{label}</small><div>{children}</div></div>;
}

function NotesPanel({ person, onAddNote }) {
  return (
    <div className="notes-panel">
      <div className="section-title"><div><h2>Notes</h2><p>Private notes attached to this profile</p></div><button className="button button-primary" onClick={onAddNote}>＋ Add a note</button></div>
      {person.notes.length ? <div className="notes-list">{person.notes.map((note) => <article className="note-card" key={note.id}><div className="note-meta"><span className="soft-badge">{note.category}</span><time>{formatDate(note.display_date)}</time></div><p>{note.body}</p></article>)}</div> : <EmptyState title="No notes yet" description={`Notes added about ${person.first_name} will show up here.`} action={<button className="button button-primary" onClick={onAddNote}>Add a note</button>} />}
    </div>
  );
}

function formStatus(form) {
  if (form.deleted_at) return "deleted";
  if (form.archived_at) return "archived";
  return form.active ? "open" : "closed";
}

const formStatusOptions = [
  ["open", "Open forms"],
  ["closed", "Closed forms"],
  ["archived", "Archived forms"],
  ["deleted", "Recently deleted"],
];

const formFieldSections = [
  {
    title: "PROFILE FIELDS",
    fields: [
      ["phone_number", "Phone number", "☎"],
      ["address", "Address", "⌖"],
      ["birthdate", "Birthdate", "▣"],
      ["gender", "Gender", "♟"],
      ["school", "School", "♧"],
      ["grade", "Grade", "▤"],
      ["primary_campus", "Primary campus", "⌖"],
      ["medical_note", "Medical note", "⌁"],
      ["custom", "Custom field", "✧"],
      ["notes", "Notes", "▣"],
      ["marital_status", "Marital status", "♡"],
      ["anniversary_date", "Anniversary date", "▣"],
      ["household_members", "Household members", "♧"],
    ],
  },
  {
    title: "WORKFLOW FIELDS",
    fields: [
      ["single_checkbox", "Single checkbox", "☑"],
      ["checkboxes", "Checkboxes", "☷"],
      ["dropdown", "Dropdown", "▾"],
    ],
  },
  {
    title: "BASIC FIELDS",
    fields: [
      ["text", "Text", "Aa"],
      ["paragraph", "Paragraph", "☷"],
      ["single_checkbox", "Single checkbox", "☑"],
      ["checkboxes", "Checkboxes", "☷"],
      ["dropdown", "Dropdown", "▾"],
      ["date", "Date", "▣"],
      ["file", "File", "▤"],
      ["section_heading", "Section heading", "★"],
      ["number", "Number", "123"],
    ],
  },
];

const formFieldLabels = Object.fromEntries(formFieldSections.flatMap((section) => section.fields.map(([type, label]) => [type, label])));

function FormBuilder({ draft, onChange, onSave, onCancel, onDelete, onPreparePreview, busy }) {
  const [activeTab, setActiveTab] = useState("fields");
  const [selectedFieldId, setSelectedFieldId] = useState(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [previewKey] = useState(() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
  const titleInputRef = useRef(null);
  const fields = draft.fields || [];
  const selectedField = fields.find((field) => field.id === selectedFieldId);
  const formPath = draft.id ? `/people/forms/${draft.id}` : "/people/forms/preview";
  const analyticsUrl = new URL("/", window.location.origin);
  analyticsUrl.searchParams.set("churchCenter", "analytics");
  analyticsUrl.searchParams.set("formPath", formPath);
  const publicFormUrl = new URL(formPath, window.location.origin);
  publicFormUrl.searchParams.set("draft", previewKey);

  function addField(fieldType) {
    const field = {
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      field_type: fieldType,
      label: formFieldLabels[fieldType] || "Custom field",
      description: "",
      required: false,
      settings: ["dropdown", "checkboxes"].includes(fieldType) ? { options: ["Option 1", "Option 2"] } : {},
    };
    onChange((current) => ({ ...current, fields: [...current.fields, field] }));
    setSelectedFieldId(field.id);
    setActiveTab("fields");
  }

  function updateField(fieldId, changes) {
    onChange((current) => ({
      ...current,
      fields: current.fields.map((field) => field.id === fieldId ? { ...field, ...changes } : field),
    }));
  }

  function removeField(fieldId) {
    onChange((current) => ({ ...current, fields: current.fields.filter((field) => field.id !== fieldId) }));
    setSelectedFieldId(null);
  }

  function duplicateDraft() {
    onChange({
      ...draft,
      name: `${draft.name} (Copy)`,
      active: true,
      archived: false,
      fields: fields.map((field) => ({
        ...field,
        id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        settings: { ...field.settings },
      })),
    });
    setSelectedFieldId(null);
    setActionsOpen(false);
  }

  function handleDrop(event) {
    event.preventDefault();
    const fieldType = event.dataTransfer.getData("application/x-pms-form-field");
    if (formFieldLabels[fieldType]) addField(fieldType);
  }

  return (
    <section className="form-builder">
      <header className="form-builder-header">
        <div className="form-builder-title-group">
          <button type="button" className="form-builder-back" onClick={onCancel}>← All forms</button>
          <input ref={titleInputRef} className="form-builder-title" aria-label="Form name" value={draft.name} maxLength="140" onChange={(event) => onChange((current) => ({ ...current, name: event.target.value }))} />
          <p>{draft.active ? "This form is publicly accessible and accepting submissions." : "This form is not accepting submissions."}</p>
        </div>
        <div className="form-builder-actions">
          <a className="button button-outline" href={publicFormUrl.toString()} target="_blank" rel="noopener noreferrer" onClick={(event) => { if (!onPreparePreview(draft, previewKey)) event.preventDefault(); }}>View on Church Center ↗</a>
          <a className="button button-outline" href={analyticsUrl.toString()} target="_blank" rel="noopener noreferrer">Analytics ↗</a>
          <div className="form-builder-action-wrap">
            <button type="button" className="button button-outline" aria-expanded={actionsOpen} onClick={() => setActionsOpen((value) => !value)}>Actions{actionsOpen ? "⌃" : "⌄"}</button>
            {actionsOpen && <div className="form-builder-action-menu">
              <button type="button" onClick={() => { setActionsOpen(false); titleInputRef.current?.focus(); titleInputRef.current?.select(); }}>Edit title</button>
              <button type="button" onClick={duplicateDraft}>Duplicate</button>
              <div className="form-builder-action-divider" />
              <button type="button" onClick={() => { setActionsOpen(false); if (window.confirm("Archive this form?")) onSave({ ...draft, active: false, archived: true }); }}>Archive form</button>
              <button type="button" className="danger" onClick={() => { setActionsOpen(false); onDelete(); }}>Delete form</button>
            </div>}
          </div>
          <button type="button" className="button button-primary" disabled={busy} onClick={() => onSave(draft)}>{busy ? "Saving…" : "Save form"}</button>
        </div>
      </header>
      <nav className="form-builder-tabs" aria-label="Form editor tabs">
        <button className={activeTab === "submissions" ? "active" : ""} onClick={() => setActiveTab("submissions")}>Submissions <span>0</span></button>
        <button className={activeTab === "fields" ? "active" : ""} onClick={() => setActiveTab("fields")}>Fields</button>
        <button className={activeTab === "automations" ? "active" : ""} onClick={() => setActiveTab("automations")}>Automations</button>
        <button className={activeTab === "settings" ? "active" : ""} onClick={() => setActiveTab("settings")}>Settings</button>
      </nav>

      {activeTab === "fields" && (
        <div className="form-builder-workspace">
          <div className="form-builder-canvas" onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
            <div className="form-canvas-heading">
              <input aria-label="Form title" value={draft.name} maxLength="140" onChange={(event) => onChange((current) => ({ ...current, name: event.target.value }))} />
              <textarea aria-label="Form description" value={draft.description} onChange={(event) => onChange((current) => ({ ...current, description: event.target.value }))} placeholder="Click to add a description" rows="1" />
            </div>
            <div className="form-identity-notice"><strong>First name, last name, and email address</strong> are always collected by every form.</div>
            {fields.length === 0 ? (
              <div className="form-builder-empty"><span aria-hidden="true">⊕</span><strong>Drag a field here to get started!</strong><p>Or select a field from the panel to add it.</p></div>
            ) : (
              <div className="form-builder-fields">
                {fields.map((field, index) => <button type="button" className={`form-builder-field${selectedFieldId === field.id ? " selected" : ""}`} key={field.id} onClick={() => setSelectedFieldId(field.id)}>
                  <span className="form-builder-field-order">{index + 1}</span>
                  <span className="form-builder-field-copy"><strong>{field.label}</strong>{field.description && <small>{field.description}</small>}<span>{fieldFieldHint(field.field_type, field.settings)}</span></span>
                  {field.required && <span className="form-builder-required">Required</span>}
                </button>)}
              </div>
            )}
          </div>
          <aside className="form-builder-palette">
            {selectedField && <section className="form-field-settings">
              <div className="form-field-settings-heading"><strong>FIELD SETTINGS</strong><button type="button" aria-label="Remove field" onClick={() => removeField(selectedField.id)}>Remove</button></div>
              <label>Field label<input value={selectedField.label} maxLength="140" onChange={(event) => updateField(selectedField.id, { label: event.target.value })} /></label>
              <label>Description<textarea value={selectedField.description || ""} maxLength="600" rows="2" onChange={(event) => updateField(selectedField.id, { description: event.target.value })} /></label>
              {["dropdown", "checkboxes"].includes(selectedField.field_type) && <label>Options<textarea value={(selectedField.settings?.options || []).join("\n")} rows="3" onChange={(event) => updateField(selectedField.id, { settings: { ...selectedField.settings, options: event.target.value.split("\n").filter((option) => option.trim()) } })} /></label>}
              {selectedField.field_type !== "section_heading" && <label className="form-field-required"><input type="checkbox" checked={selectedField.required} onChange={(event) => updateField(selectedField.id, { required: event.target.checked })} />Required field</label>}
            </section>}
            <div className="form-builder-palette-heading">ADD A FIELD</div>
            {formFieldSections.map((section) => <section className="form-builder-palette-section" key={section.title}>
              <h3>{section.title}{section.title !== "PROFILE FIELDS" && <span title={`${section.title.toLowerCase()} can be added to your form.`} aria-label={`About ${section.title.toLowerCase()}`}>ⓘ</span>}</h3>
              <div className="form-builder-palette-grid">{section.fields.map(([type, label, icon]) => <button type="button" draggable onDragStart={(event) => event.dataTransfer.setData("application/x-pms-form-field", type)} key={type} onClick={() => addField(type)}><span aria-hidden="true">{icon}</span>{label}</button>)}</div>
            </section>)}
          </aside>
        </div>
      )}
      {activeTab === "submissions" && <div className="form-builder-tab-content"><div className="form-builder-tab-heading"><h2>Submissions</h2><span>0 submissions</span></div><div className="form-builder-tab-empty"><span>▤</span><h3>No submissions yet</h3><p>Responses will appear here when form submissions are connected.</p></div></div>}
      {activeTab === "automations" && <div className="form-builder-tab-content"><div className="form-builder-tab-heading"><h2>Automations</h2></div><div className="form-builder-tab-empty"><span>✧</span><h3>No automations yet</h3><p>Automations are not configured for forms yet.</p></div></div>}
      {activeTab === "settings" && <div className="form-builder-settings">
        <h2>Form settings</h2>
        <label>Category<input value={draft.category} maxLength="80" placeholder="Optional category" onChange={(event) => onChange((current) => ({ ...current, category: event.target.value }))} /></label>
        <label className="form-builder-setting-toggle"><input type="checkbox" checked={draft.active} onChange={(event) => onChange((current) => ({ ...current, active: event.target.checked }))} /><span><strong>Accepting submissions</strong><small>Allow people to submit this form.</small></span></label>
        <label className="form-builder-setting-toggle"><input type="checkbox" checked={draft.login_required} onChange={(event) => onChange((current) => ({ ...current, login_required: event.target.checked }))} /><span><strong>Require sign-in</strong><small>Require a person to be signed in to submit.</small></span></label>
        <label className="form-builder-setting-toggle"><input type="checkbox" checked={draft.notify_submitter} onChange={(event) => onChange((current) => ({ ...current, notify_submitter: event.target.checked }))} /><span><strong>Notify submitter</strong><small>Send a confirmation when submissions are enabled.</small></span></label>
        <label className="form-builder-setting-toggle"><input type="checkbox" checked={draft.allow_household_members} onChange={(event) => onChange((current) => ({ ...current, allow_household_members: event.target.checked }))} /><span><strong>Allow household members</strong><small>Allow a household member to be selected on the form.</small></span></label>
      </div>}
    </section>
  );
}

function ChurchCenterPublicFormPage() {
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [submitMessage, setSubmitMessage] = useState("");
  const [organizationName, setOrganizationName] = useState("");

  useEffect(() => {
    api("/organization")
      .then((result) => setOrganizationName(result.name || ""))
      .catch(() => setOrganizationName(""));
  }, []);

  useEffect(() => {
    document.title = organizationName || "Church Center";
  }, [organizationName]);

  useEffect(() => {
    const previewKey = new URLSearchParams(window.location.search).get("draft");
    if (!previewKey) {
      setError("This form preview link is missing its draft reference.");
      return;
    }
    try {
      const savedDraft = window.localStorage.getItem(`pms-church-center-preview-${previewKey}`);
      if (!savedDraft) {
        setError("This form preview is no longer available. Return to the form editor and open the preview again.");
        return;
      }
      const parsedDraft = JSON.parse(savedDraft);
      if (typeof parsedDraft.name !== "string" || !Array.isArray(parsedDraft.fields)) {
        setError("The form preview data is invalid. Return to the form editor and try again.");
        return;
      }
      setForm(parsedDraft);
    } catch (reason) {
      setError(`Unable to load this form preview: ${reason.message || "browser storage is unavailable."}`);
    }
  }, []);

  function submitPreview(event) {
    event.preventDefault();
    setSubmitMessage("This local preview does not send submissions.");
  }

  return (
    <div className="public-form-page">
      <ChurchCenterPublicHeader organizationName={organizationName} />
      <main className="public-form-main">
        {error ? <div className="public-form-error" role="alert">{error}</div> : form && <>
          <h1>{form.name || "Untitled Form"}</h1>
          {form.description && <p className="public-form-description">{form.description}</p>}
          <form onSubmit={submitPreview}>
            <label className="public-form-label"><span className="public-form-label-title">Your name <span>*</span></span>
              <span className="public-form-name-fields"><input name="first_name" placeholder="First name" required /><input name="last_name" placeholder="Last name" required /></span>
            </label>
            <label className="public-form-label"><span className="public-form-label-title">Email address <span>*</span></span><input type="email" name="email" placeholder="name@example.com" required /></label>
            {form.fields.map((field, index) => <PublicFormField field={field} key={field.id || `${field.field_type}-${index}`} />)}
            <div className="public-form-submit-wrap"><button type="submit">Submit</button></div>
            {submitMessage && <p className="public-form-submit-message" role="status">{submitMessage}</p>}
          </form>
        </>}
      </main>
      <ChurchCenterPublicFooter organizationName={organizationName} />
    </div>
  );
}

function ChurchCenterPublicPage() {
  const section = window.location.pathname.split("/").filter(Boolean).pop();
  const initialPasswordSetupToken = new URLSearchParams(window.location.search).get("token") || "";
  const [loginEmail, setLoginEmail] = useState("");
  const [passwordSetupToken, setPasswordSetupToken] = useState(initialPasswordSetupToken);
  const [loginPassword, setLoginPassword] = useState("");
  const [setupPasswordValue, setSetupPasswordValue] = useState("");
  const [confirmSetupPassword, setConfirmSetupPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginUser, setLoginUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginStep, setLoginStep] = useState(initialPasswordSetupToken ? "set-password" : "login");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [loginNotice, setLoginNotice] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const pageTitles = {
    announcements: "Announcements",
    give: "Give",
    groups: "Groups",
    signups: "Signups",
    login: "Log in",
    profile: "My profile",
  };

  useEffect(() => {
    document.title = organizationName
      ? `${pageTitles[section] || "Church Center"} · ${organizationName}`
      : pageTitles[section] || "Church Center";
  }, [section, organizationName]);

  useEffect(() => {
    let active = true;
    api("/organization")
      .then((result) => active && setOrganizationName(result.name || ""))
      .catch(() => active && setOrganizationName(""));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setAuthLoading(true);
    api("/auth/me", { credentials: "include" })
      .then((result) => {
        if (active) setLoginUser(result.authenticated && !initialPasswordSetupToken ? result.user : null);
      })
      .catch((reason) => {
        if (active) {
          setLoginUser(null);
          if (section === "login" || section === "profile") setLoginError(reason.message);
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => { active = false; };
  }, [initialPasswordSetupToken, section]);

  async function signInWithPassword(event) {
    event.preventDefault();
    setLoginBusy(true);
    setLoginError("");
    setLoginNotice("");
    try {
      const result = await api("/auth/password/login", {
        method: "POST",
        body: jsonBody({ email: loginEmail, password: loginPassword }),
        credentials: "include",
      });
      setLoginUser(result.user);
      setLoginStep("signed-in");
    } catch (reason) {
      setLoginError(reason.message === "Email or password is incorrect."
        ? "Email or password is incorrect. If this is your first sign-in, use “Set up or reset password” below."
        : reason.message);
    } finally {
      setLoginBusy(false);
    }
  }

  async function sendPasswordSetupLink(event) {
    event.preventDefault();
    setLoginBusy(true);
    setLoginError("");
    setLoginNotice("");
    try {
      const result = await api("/auth/email/request", {
        method: "POST",
        body: jsonBody({ email: loginEmail }),
        credentials: "include",
      });
      setLoginStep("setup-link-sent");
      setLoginNotice(result.delivery_mode === "console"
        ? "In local development, password setup links are printed in the backend terminal."
        : "If this address is eligible, a password setup link has been sent. It expires in 10 minutes.");
    } catch (reason) {
      setLoginError(reason.message);
    } finally {
      setLoginBusy(false);
    }
  }

  async function finishPasswordSetup(event) {
    event.preventDefault();
    if (setupPasswordValue !== confirmSetupPassword) {
      setLoginError("The passwords don’t match.");
      return;
    }
    setLoginBusy(true);
    setLoginError("");
    setLoginNotice("");
    try {
      const result = await api("/auth/password/setup", {
        method: "POST",
        body: jsonBody({ token: passwordSetupToken, password: setupPasswordValue }),
        credentials: "include",
      });
      setLoginUser(result.user);
      setLoginStep("signed-in");
      setPasswordSetupToken("");
      setLoginPassword("");
      setSetupPasswordValue("");
      setConfirmSetupPassword("");
      const url = new URL(window.location.href);
      url.searchParams.delete("token");
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    } catch (reason) {
      setLoginError(reason.message);
    } finally {
      setLoginBusy(false);
    }
  }

  function useAnotherEmail() {
    const url = new URL(window.location.href);
    url.searchParams.delete("token");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    setPasswordSetupToken("");
    setSetupPasswordValue("");
    setConfirmSetupPassword("");
    setLoginStep("setup-email");
    setLoginError("");
    setLoginNotice("");
  }

  async function signOut() {
    setLoginBusy(true);
    setLoginError("");
    try {
      await api("/auth/logout", { method: "POST", credentials: "include" });
      setLoginUser(null);
      setLoginPassword("");
      setSetupPasswordValue("");
      setConfirmSetupPassword("");
      setPasswordSetupToken("");
      setLoginStep("login");
      setLoginNotice("You have been signed out.");
    } catch (reason) {
      setLoginError(reason.message);
    } finally {
      setLoginBusy(false);
    }
  }

  function loginDestination() {
    if (loginUser?.role !== "admin") return "/church-center/profile";
    const requested = new URLSearchParams(window.location.search).get("next");
    if (requested) {
      try {
        const target = new URL(requested, window.location.origin);
        if (target.origin === window.location.origin && target.pathname !== "/church-center/login") {
          return `${target.pathname}${target.search}${target.hash}`;
        }
      } catch {
        return "/";
      }
    }
    return "/";
  }

  return (
    <div className="public-form-page">
      <ChurchCenterPublicHeader activePage={section} user={loginUser} organizationName={organizationName} />
      {section === "login"
        ? <main className="cc-public-login-main">
          <section className="cc-login-card">
            <aside className="cc-login-welcome">
              <div className="cc-login-monogram" aria-hidden="true">RJ</div>
              <p className="cc-login-welcome-label">RIVER JORDAN MINISTRIES</p>
              <h1>A place to grow together.</h1>
              <p>Stay connected with your church community, wherever life takes you.</p>
              <div className="cc-login-welcome-mark" aria-hidden="true"><span /><span /></div>
            </aside>
            <div className="cc-login-content">
              {loginUser
                ? <div className="cc-login-success">
                  <span className="cc-login-eyebrow">YOU’RE SIGNED IN</span>
                  <h2>Welcome back</h2>
                  <p>You’re signed in as <strong>{loginUser.email}</strong>.</p>
                  <a className="cc-login-submit" href={loginDestination()}>{loginUser.role === "admin" ? "Continue to staff app" : "Open my profile"}</a>
                  <button className="cc-login-back" type="button" disabled={loginBusy} onClick={signOut}>{loginBusy ? "Signing out…" : "Sign out"}</button>
                </div>
                : <>
                  <header className="cc-login-heading">
                    <span className="cc-login-eyebrow">{loginStep === "login" ? "MEMBER & STAFF PORTAL" : "ACCOUNT SECURITY"}</span>
                    <h2>{loginStep === "login" ? "Welcome back" : loginStep === "setup-email" ? "Set up or reset password" : loginStep === "setup-link-sent" ? "Check your email" : "Choose a password"}</h2>
                    <p>{loginStep === "login"
                      ? "Sign in with your email and password."
                      : loginStep === "setup-email"
                        ? "We’ll email a secure link to set or reset your password."
                        : loginStep === "setup-link-sent"
                          ? "If this address is eligible, a password setup link has been sent."
                          : "Choose a new password. The setup link works once and expires in 10 minutes."}</p>
                  </header>
                  {loginStep === "login"
                    ? <form className="cc-login-form" onSubmit={signInWithPassword}>
                      <label className="cc-login-field" htmlFor="church-center-email">
                        <span>Email address</span>
                        <input id="church-center-email" type="email" autoComplete="username" value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} placeholder="you@example.com" required />
                      </label>
                      <label className="cc-login-field" htmlFor="church-center-password">
                        <span>Password</span>
                        <span className="cc-login-password-wrap">
                          <input id="church-center-password" type={showLoginPassword ? "text" : "password"} autoComplete="current-password" value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} placeholder="Enter your password" required />
                          <button type="button" onClick={() => setShowLoginPassword((visible) => !visible)} aria-label={showLoginPassword ? "Hide password" : "Show password"}>{showLoginPassword ? "Hide" : "Show"}</button>
                        </span>
                      </label>
                      <button className="cc-login-submit" type="submit" disabled={loginBusy}>{loginBusy ? "Signing in…" : "Sign in"}</button>
                      <button className="cc-login-link" type="button" disabled={loginBusy} onClick={() => { setLoginStep("setup-email"); setLoginError(""); setLoginNotice(""); }}>Set up or reset password</button>
                    </form>
                    : loginStep === "set-password"
                      ? <form className="cc-login-form" onSubmit={finishPasswordSetup}>
                        <label className="cc-login-field" htmlFor="password-setup-password">
                          <span>New password</span>
                          <input id="password-setup-password" type="password" autoComplete="new-password" minLength={10} maxLength={128} value={setupPasswordValue} onChange={(event) => setSetupPasswordValue(event.target.value)} placeholder="At least 10 characters" required />
                        </label>
                        <label className="cc-login-field" htmlFor="password-setup-confirm">
                          <span>Confirm new password</span>
                          <input id="password-setup-confirm" type="password" autoComplete="new-password" minLength={10} maxLength={128} value={confirmSetupPassword} onChange={(event) => setConfirmSetupPassword(event.target.value)} placeholder="Re-enter your password" required />
                        </label>
                        <p className="cc-login-password-hint">Use at least 10 characters.</p>
                        <button className="cc-login-submit" type="submit" disabled={loginBusy}>{loginBusy ? "Saving password…" : "Set password"}</button>
                        <button className="cc-login-back" type="button" disabled={loginBusy} onClick={useAnotherEmail}>Request a new setup link</button>
                      </form>
                      : <form className="cc-login-form" onSubmit={sendPasswordSetupLink}>
                        <label className="cc-login-field" htmlFor="password-setup-email">
                          <span>Email address</span>
                          <input id="password-setup-email" type="email" autoComplete="email" value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} placeholder="you@example.com" required />
                        </label>
                        <button className="cc-login-submit" type="submit" disabled={loginBusy}>{loginBusy ? "Sending link…" : loginStep === "setup-link-sent" ? "Send another link" : "Email setup link"}</button>
                        <button className="cc-login-back" type="button" disabled={loginBusy} onClick={() => { setLoginStep("login"); setLoginError(""); setLoginNotice(""); }}>Back to sign in</button>
                      </form>}
                  {loginError && <p className="cc-login-message cc-login-error" role="alert">{loginError}</p>}
                  {loginNotice && <p className="cc-login-message cc-login-notice" role="status">{loginNotice}</p>}
                  <p className="cc-login-privacy"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M8 1.5 13 3.4v4.1c0 3.3-2.1 5.7-5 7-2.9-1.3-5-3.7-5-7V3.4l5-1.9Zm0 1.3L4.2 4.2v3.3c0 2.5 1.5 4.4 3.8 5.6 2.3-1.2 3.8-3.1 3.8-5.6V4.2L8 2.8Zm-.7 6.7L5.5 7.7l-.9.9 2.7 2.7 4.1-4.1-.9-.9-3.2 3.2Z" /></svg> Your account is protected and your information stays private.</p>
                </>}
            </div>
          </section>
        </main>
        : section === "profile"
          ? <main className="cc-member-main"><MemberProfilePage user={loginUser} authLoading={authLoading} authError={loginError} /></main>
        : <main className={`cc-public-main cc-public-${section}`}>
          {section === "announcements" && <PublicEmptyState
            icon="announcements"
            title="No announcements"
            message="There are no announcements at this time."
          />}
          {section === "give" && <PublicEmptyState
            icon="give"
            message="We're not quite ready for online donations yet."
          />}
          {section === "groups" && <PublicEmptyState
            icon="groups"
            message="We don't have any groups available to browse yet"
          />}
          {section === "signups" && <PublicEmptyState
            icon="signups"
            message="Looks like there aren't any events available"
            showEventsBar
          />}
          {!pageTitles[section] && <div className="public-form-error" role="alert">This Church Center page is unavailable.</div>}
        </main>}
      <ChurchCenterPublicFooter organizationName={organizationName} />
    </div>
  );
}

function PublicEmptyState({ icon, title, message, showEventsBar = false }) {
  return <div className="cc-public-empty-state">
    {showEventsBar && <div className="cc-public-events-bar" aria-hidden="true" />}
    <svg className={`cc-public-icon cc-public-icon-${icon}`} viewBox="0 0 32 32" aria-hidden="true">
      {icon === "announcements" && <path d="M4 12h6l14-7v22l-14-7H4v-8Zm22-1.5a7 7 0 0 1 0 15v-2.8a4.2 4.2 0 0 0 0-9.4v-2.8Z" />}
      {icon === "give" && <><rect x="4" y="5" width="24" height="22" rx="2" /><path d="m7 23 6-7 4 4 3-3 5 6H7Zm2-13h6v2H9z" /></>}
      {icon === "groups" && <><circle cx="16" cy="8" r="3" /><circle cx="7" cy="13" r="2.5" /><circle cx="25" cy="13" r="2.5" /><path d="M10 25c0-5 2-8 6-8s6 3 6 8H10Zm-8 0c0-4 1.4-6.5 4.5-6.5 1 0 1.8.3 2.5.8A12 12 0 0 0 8 25H2Zm20 0a12 12 0 0 0-1-5.7c.7-.5 1.5-.8 2.5-.8 3.1 0 4.5 2.5 4.5 6.5h-6Z" /></>}
      {icon === "signups" && <><rect x="5" y="7" width="22" height="20" rx="2" /><path d="M10 4v6m12-6v6M5 13h22M11 18h4v4h-4z" /></>}
    </svg>
    {title && <h1>{title}</h1>}
    <p>{message}</p>
  </div>;
}

function ChurchCenterPublicHeader({ activePage = "", user = null, organizationName = "" }) {
  const links = [
    { label: "Announcements", href: "/church-center/announcements", page: "announcements" },
    { label: "Give", href: "/church-center/give", page: "give" },
    { label: "Groups", href: "/church-center/groups", page: "groups" },
    { label: "Signups", href: "/church-center/signups", page: "signups" },
  ];
  if (user) {
    links.push({ label: "My profile", href: "/church-center/profile", page: "profile" });
    if (user.role === "admin") links.push({ label: "Staff app", href: "/" });
    links.push({ label: "Account", href: "/church-center/login", page: "login" });
  } else {
    links.push({ label: "Log in", href: "/church-center/login", page: "login" });
  }

  return <header className="public-form-header">
    <a className="public-form-brand" href="/church-center/announcements">{organizationName || "Organization"}</a>
    <nav aria-label="Church Center links">
      {links.map(({ label, href, page }) => <a href={href} aria-current={activePage === page ? "page" : undefined} key={href}>{label}</a>)}
    </nav>
  </header>;
}

function MemberProfilePage({ user, authLoading, authError }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    if (!user?.person_id) {
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    api("/member/profile")
      .then((result) => {
        if (active) setProfile(result);
      })
      .catch((reason) => {
        if (active) setError(reason.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [user?.person_id]);

  async function saveProfile(event) {
    event.preventDefault();
    if (!profile) return;
    setBusy(true);
    setError("");
    setNotice("");
    const editableFields = ["phone", "street_line_1", "street_line_2", "city", "state", "zip", "country_code"];
    const body = Object.fromEntries(editableFields.map((field) => [field, profile[field]?.trim() || null]));
    try {
      const updated = await api("/member/profile", { method: "PATCH", body: jsonBody(body) });
      setProfile(updated);
      setNotice("Your contact details have been updated.");
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  if (authLoading || loading) return <div className="cc-member-state" role="status">Loading your profile…</div>;
  if (!user) {
    return <section className="cc-member-state">
      <h1>Sign in to view your profile</h1>
      {authError && <p role="alert">{authError}</p>}
      <a className="cc-member-button" href="/church-center/login?next=%2Fchurch-center%2Fprofile">Continue with email</a>
    </section>;
  }
  if (!user.person_id) {
    return <section className="cc-member-state">
      <h1>No member profile is linked</h1>
      <p>This verified account has staff access but is not linked to a People profile.</p>
      {user.role === "admin" && <a className="cc-member-button" href="/">Open the staff app</a>}
    </section>;
  }
  if (error && !profile) {
    return <section className="cc-member-state">
      <h1>Unable to load your profile</h1>
      <p role="alert">{error}</p>
      <a href="/church-center/login">Return to account</a>
    </section>;
  }
  if (!profile) return null;

  return <section className="cc-member-profile">
    <div className="cc-member-heading">
      <p className="cc-member-eyebrow">MY ACCOUNT</p>
      <h1>{profile.first_name} {profile.last_name}</h1>
      <p>View your household and keep your contact details up to date.</p>
    </div>
    {error && <p className="cc-member-error" role="alert">{error}</p>}
    {notice && <p className="cc-member-notice" role="status">{notice}</p>}
    <form className="cc-member-contact" onSubmit={saveProfile}>
      <h2>Contact details</h2>
      <label>Verified sign-in email<input type="email" value={profile.verified_email} readOnly /></label>
      <p className="cc-member-help">Your verified email is used to sign in and can’t be changed here.</p>
      <label>Phone<input type="tel" autoComplete="tel" value={profile.phone || ""} onChange={(event) => setProfile((current) => ({ ...current, phone: event.target.value }))} /></label>
      <label>Address line 1<input autoComplete="address-line1" value={profile.street_line_1 || ""} onChange={(event) => setProfile((current) => ({ ...current, street_line_1: event.target.value }))} /></label>
      <label>Address line 2<input autoComplete="address-line2" value={profile.street_line_2 || ""} onChange={(event) => setProfile((current) => ({ ...current, street_line_2: event.target.value }))} /></label>
      <div className="cc-member-address-row">
        <label>City<input autoComplete="address-level2" value={profile.city || ""} onChange={(event) => setProfile((current) => ({ ...current, city: event.target.value }))} /></label>
        <label>State / region<input autoComplete="address-level1" value={profile.state || ""} onChange={(event) => setProfile((current) => ({ ...current, state: event.target.value }))} /></label>
      </div>
      <div className="cc-member-address-row">
        <label>Postal code<input autoComplete="postal-code" value={profile.zip || ""} onChange={(event) => setProfile((current) => ({ ...current, zip: event.target.value }))} /></label>
        <label>Country code<input autoComplete="country" maxLength="2" value={profile.country_code || ""} onChange={(event) => setProfile((current) => ({ ...current, country_code: event.target.value }))} /></label>
      </div>
      <button className="cc-member-button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save contact details"}</button>
    </form>
    <section className="cc-member-households">
      <h2>Household</h2>
      {profile.households.length === 0
        ? <p>You are not currently linked to a household.</p>
        : profile.households.map((household) => <article className="cc-member-household" key={household.name}>
          <h3>{household.name}</h3>
          <ul>{household.members.map((member) => <li key={member.person_id}>
            <span>{member.name}</span><span>{member.role || "Member"}</span>
          </li>)}</ul>
        </article>)}
    </section>
  </section>;
}

function ChurchCenterPublicFooter({ organizationName = "" }) {
  return <footer className="public-form-footer">
    <div><span>Terms of Service</span><span>Privacy Policy</span></div>
    <div>{organizationName || "Organization"}</div>
    <span>Get QR code</span>
  </footer>;
}

function PublicFormField({ field }) {
  const fieldType = field.field_type;
  const inputType = fieldType === "date" || fieldType === "birthdate" || fieldType === "anniversary_date"
    ? "date"
    : fieldType === "number" ? "number" : "text";
  const options = field.settings?.options || [];

  if (fieldType === "section_heading") return <h2 className="public-form-section-heading">{field.label}</h2>;
  if (fieldType === "single_checkbox") return <label className="public-form-checkbox"><input type="checkbox" required={field.required} />{field.label}{field.required && <span>*</span>}</label>;
  if (fieldType === "checkboxes") return <fieldset className="public-form-checkbox-group"><legend>{field.label}{field.required && <span>*</span>}</legend>{options.map((option) => <label key={option}><input type="checkbox" />{option}</label>)}</fieldset>;

  return <label className="public-form-label"><span className="public-form-label-title">{field.label}{field.required && <span>*</span>}</span>
    {fieldType === "paragraph" || fieldType === "notes"
      ? <textarea required={field.required} placeholder={field.description || ""} rows="3" />
      : fieldType === "dropdown"
        ? <select required={field.required} defaultValue=""><option value="" disabled>Select an option</option>{options.map((option) => <option key={option}>{option}</option>)}</select>
        : <input type={fieldType === "file" ? "file" : inputType} required={field.required} placeholder={field.description || ""} />}
  </label>;
}

function fieldFieldHint(fieldType, settings = {}) {
  if (fieldType === "dropdown" || fieldType === "checkboxes") return (settings.options || []).join(" · ") || "No choices added";
  if (fieldType === "paragraph") return "Long answer";
  if (fieldType === "single_checkbox") return "Checkbox";
  return formFieldLabels[fieldType] || "Short answer";
}

function FormsPage({ forms, spamView, onSpamView, onNewForm, onDuplicateForm, onStatusChange }) {
  const [tab, setTab] = useState("open");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("open");
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [category, setCategory] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [bannerVisible, setBannerVisible] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState(["submissions", "automations", "category", "lastSubmission", "createdOn"]);
  const [recentOnly, setRecentOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [actionsOpenId, setActionsOpenId] = useState(null);
  const [actionsPosition, setActionsPosition] = useState({ top: 0, left: 0 });
  const [recentIds, setRecentIds] = useState([]);
  const [selectedForm, setSelectedForm] = useState(null);
  const statusDropdownRef = useRef(null);
  const columnsPickerRef = useRef(null);
  const actionsButtonRef = useRef(null);
  const actionsMenuRef = useRef(null);
  const tableColumns = [
    ["submissions", "Submissions"],
    ["automations", "Automations"],
    ["category", "Category"],
    ["lastSubmission", "Last submission"],
    ["createdOn", "Created on"],
  ];
  const categories = [...new Set(forms.map((form) => form.category).filter(Boolean))].sort();
  const openCount = forms.filter((form) => formStatus(form) === "open").length;
  const viewedForms = recentIds.map((id) => forms.find((form) => form.id === id)).filter(Boolean);
  const filteredForms = (tab === "recent" || recentOnly ? viewedForms : forms).filter((form) => {
    if (formStatus(form) !== status) return false;
    if (category && form.category !== category) return false;
    return form.name.toLowerCase().includes(search.trim().toLowerCase());
  });
  const allVisibleSelected = filteredForms.length > 0 && filteredForms.every((form) => selectedIds.includes(form.id));

  useEffect(() => {
    if (!statusMenuOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!statusDropdownRef.current?.contains(event.target)) setStatusMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [statusMenuOpen]);

  useEffect(() => {
    if (!columnsOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!columnsPickerRef.current?.contains(event.target)) setColumnsOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [columnsOpen]);

  useEffect(() => {
    if (actionsOpenId === null) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!actionsMenuRef.current?.contains(event.target) && !actionsButtonRef.current?.contains(event.target)) {
        setActionsOpenId(null);
      }
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setActionsOpenId(null);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [actionsOpenId]);

  function toggleSelected(formId) {
    setSelectedIds((ids) => ids.includes(formId) ? ids.filter((id) => id !== formId) : [...ids, formId]);
  }

  function toggleAllVisible() {
    setSelectedIds((ids) => allVisibleSelected
      ? ids.filter((id) => !filteredForms.some((form) => form.id === id))
      : [...new Set([...ids, ...filteredForms.map((form) => form.id)])]);
  }

  function toggleColumn(column) {
    setVisibleColumns((columns) => columns.includes(column)
      ? columns.filter((item) => item !== column)
      : [...columns, column]);
  }

  function toggleFormActions(event, formId) {
    if (actionsOpenId === formId) {
      setActionsOpenId(null);
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    const menuHeight = 280;
    setActionsPosition({
      top: bounds.bottom + menuHeight + 4 > window.innerHeight
        ? Math.max(8, bounds.top - menuHeight - 4)
        : bounds.bottom + 4,
      left: Math.max(8, Math.min(bounds.right - 190, window.innerWidth - 198)),
    });
    setActionsOpenId(formId);
  }

  function viewForm(form) {
    setRecentIds((ids) => [form.id, ...ids.filter((id) => id !== form.id)]);
    setSelectedForm(form);
    setActionsOpenId(null);
  }

  return (
    <section className="forms-page">
      <header className="forms-page-heading">
        <h1>Forms</h1>
        <div className="forms-page-actions">
          <button type="button" className="forms-spam-button" onClick={() => onSpamView(!spamView)}>{spamView ? "All forms" : "Spam submissions"}</button>
          <button type="button" className="forms-new-button" onClick={onNewForm}>＋ New form</button>
        </div>
      </header>
      {!spamView && bannerVisible && <aside className="forms-info-banner">
        <span className="forms-info-icon" aria-hidden="true">i</span>
        <p><strong>Manage your community forms</strong><span>Review form details and status here. Submission analytics and automation controls are not configured yet.</span></p>
        <button type="button" className="forms-learn-more" onClick={() => setHelpOpen(true)}>Learn more</button>
        <button type="button" className="forms-banner-close" aria-label="Dismiss information banner" onClick={() => setBannerVisible(false)}>×</button>
      </aside>}
      {spamView ? (
        <div className="spam-empty">
          <EmptyState title="No spam submissions" description="Spam form submissions will appear here." action={<button className="button button-outline" onClick={() => onSpamView(false)}>Back to forms</button>} />
        </div>
      ) : (
        <>
          <div className="forms-tabs">
            <button className={tab === "recent" ? "forms-tab active" : "forms-tab"} onClick={() => { setTab("recent"); setRecentOnly(true); }}>Recently viewed <span>{viewedForms.length}</span></button>
            <button className={tab === "open" ? "forms-tab active" : "forms-tab"} onClick={() => { setTab("open"); setRecentOnly(false); setStatus("open"); }}>Open <span>{openCount}</span></button>
          </div>
          <div className={`forms-layout${showFilters ? " with-filter-sidebar" : ""}`}>
            {showFilters && <aside className="forms-filter-sidebar">
              <div className="forms-filter-heading"><h3>Filter</h3><button className="icon-button" aria-label="Close filters" onClick={() => setShowFilters(false)}>×</button></div>
              <label className="forms-filter-label">Category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <fieldset className="forms-filter-group"><legend>Status</legend>{formStatusOptions.map(([value, label]) => <label className="forms-radio-option" key={value}><input type="radio" name="form-status" checked={status === value} onChange={() => setStatus(value)} />{label}</label>)}</fieldset>
              <div className="forms-filter-group"><div className="forms-filter-group-title">Access</div><input className="forms-admin-search" type="search" disabled placeholder="Admin access is not configured" aria-label="Search admins with access" /><p className="forms-filter-hint">Form access permissions are not configured yet.</p></div>
              <fieldset className="forms-filter-group"><legend>Additional filters</legend><label className="forms-radio-option"><input type="checkbox" checked={recentOnly} onChange={(event) => { setRecentOnly(event.target.checked); setTab("open"); }} />Recently viewed</label></fieldset>
              <button className="text-button forms-clear-filters" onClick={() => { setStatus("open"); setCategory(""); setSearch(""); setRecentOnly(false); setTab("open"); }}>Clear filters</button>
            </aside>}
            <div className="forms-table-panel">
              <div className="forms-toolbar">
                <button className={`forms-filter-button${showFilters ? " active" : ""}`} aria-expanded={showFilters} onClick={() => setShowFilters((value) => !value)}>Filter <span aria-hidden="true">☷</span></button>
                <div className="forms-status-dropdown" ref={statusDropdownRef} onKeyDown={(event) => { if (event.key === "Escape") setStatusMenuOpen(false); }}>
                  <button type="button" className="forms-status-chip" aria-haspopup="menu" aria-expanded={statusMenuOpen} onClick={() => setStatusMenuOpen((isOpen) => !isOpen)}>
                    <span>Status</span><strong>{formStatusOptions.find(([value]) => value === status)?.[1]}</strong><span className="forms-status-chevron" aria-hidden="true">{statusMenuOpen ? "⌃" : "⌄"}</span>
                  </button>
                  {statusMenuOpen && <div className="forms-status-menu" role="menu" aria-label="Filter forms by status">{formStatusOptions.map(([value, label]) => <button type="button" role="menuitemradio" aria-checked={status === value} className={status === value ? "selected" : ""} key={value} onClick={() => { setStatus(value); setStatusMenuOpen(false); }}>{label}</button>)}</div>}
                </div>
                <label className="forms-search"><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by form name" /></label>
              </div>
              <div className="forms-count-row">
                <span>{filteredForms.length} {filteredForms.length === 1 ? "form" : "forms"}{selectedIds.length > 0 && <span className="forms-selected">{selectedIds.length} selected</span>}</span>
                <div className="forms-column-picker" ref={columnsPickerRef}>
                  <button type="button" className="forms-column-button" aria-label="Choose table columns" aria-expanded={columnsOpen} onClick={() => setColumnsOpen((value) => !value)}>✎⌄</button>
                  {columnsOpen && <div className="forms-column-menu" role="group" aria-label="Visible table columns">
                    {tableColumns.map(([column, label]) => <label key={column}><input type="checkbox" checked={visibleColumns.includes(column)} onChange={() => toggleColumn(column)} />{label}</label>)}
                  </div>}
                </div>
              </div>
              <div className="forms-table-scroll">
                <table className="forms-table">
                  <thead><tr><th className="form-check-cell"><input type="checkbox" checked={allVisibleSelected} onChange={toggleAllVisible} aria-label="Select all visible forms" /></th><th>NAME <span>⌃</span></th>{visibleColumns.includes("submissions") && <th>SUBMISSIONS</th>}{visibleColumns.includes("automations") && <th>AUTOMATIONS</th>}{visibleColumns.includes("category") && <th>CATEGORY</th>}{visibleColumns.includes("lastSubmission") && <th>LAST SUBMISSION</th>}{visibleColumns.includes("createdOn") && <th>CREATED ON</th>}<th aria-label="Actions" /></tr></thead>
                  <tbody>{filteredForms.map((form) => {
                    const currentStatus = formStatus(form);
                    const analyticsUrl = new URL("/", window.location.origin);
                    analyticsUrl.searchParams.set("churchCenter", "analytics");
                    analyticsUrl.searchParams.set("formPath", `/people/forms/${form.id}`);
                    return <tr key={form.id}>
                      <td className="form-check-cell"><input type="checkbox" checked={selectedIds.includes(form.id)} onChange={() => toggleSelected(form.id)} aria-label={`Select ${form.name}`} /></td>
                      <td><button className="form-name-button" onClick={() => viewForm(form)}>{form.name}</button></td>
                      {visibleColumns.includes("submissions") && <td>{form.submission_count ?? 0}</td>}
                      {visibleColumns.includes("automations") && <td>{form.automation_count ?? 0}</td>}
                      {visibleColumns.includes("category") && <td>{form.category || <span className="muted">—</span>}</td>}
                      {visibleColumns.includes("lastSubmission") && <td>{form.last_submission_at ? formatNumericDate(form.last_submission_at) : <span className="muted">—</span>}</td>}
                      {visibleColumns.includes("createdOn") && <td>{formatNumericDate(form.created_at)}</td>}
                      <td className="form-actions-cell">
                        <div className="form-row-action-wrap">
                          <button ref={actionsOpenId === form.id ? actionsButtonRef : null} type="button" className="form-row-action" aria-haspopup="menu" aria-expanded={actionsOpenId === form.id} onClick={(event) => toggleFormActions(event, form.id)}>Actions{actionsOpenId === form.id ? "⌃" : "⌄"}</button>
                          {actionsOpenId === form.id && <div ref={actionsMenuRef} className="form-action-menu" role="menu" style={{ top: actionsPosition.top, left: actionsPosition.left }}>
                            <button type="button" role="menuitem" disabled title="Editing saved forms is not available yet">Edit fields</button>
                            <button type="button" role="menuitem" disabled title="Form automations are not configured yet">Manage automations</button>
                            <button type="button" role="menuitem" disabled title="Editing saved form settings is not available yet">Manage settings</button>
                            <button type="button" role="menuitem" onClick={() => { setActionsOpenId(null); onDuplicateForm(form); }}>Duplicate</button>
                            <a className="form-action-menu-link" role="menuitem" href={analyticsUrl.toString()} target="_blank" rel="noopener noreferrer" onClick={() => window.setTimeout(() => setActionsOpenId(null), 0)}>View analytics</a>
                            <button type="button" role="menuitem" onClick={() => viewForm(form)}>View form</button>
                            <div className="form-action-divider" />
                            {(currentStatus === "open" || currentStatus === "closed") && <button type="button" role="menuitem" onClick={() => { setActionsOpenId(null); onStatusChange(form.id, "archived"); }}>Archive form</button>}
                            {currentStatus === "open" && <button type="button" role="menuitem" onClick={() => { setActionsOpenId(null); onStatusChange(form.id, "closed"); }}>Close form</button>}
                            {currentStatus === "closed" && <button type="button" role="menuitem" onClick={() => { setActionsOpenId(null); onStatusChange(form.id, "open"); }}>Reopen form</button>}
                            {currentStatus !== "deleted" && <button type="button" role="menuitem" className="form-action-danger" onClick={() => { if (window.confirm(`Move "${form.name}" to recently deleted?`)) { setActionsOpenId(null); onStatusChange(form.id, "deleted"); } }}>Delete form</button>}
                            {(currentStatus === "archived" || currentStatus === "deleted") && <button type="button" role="menuitem" onClick={() => { setActionsOpenId(null); onStatusChange(form.id, "open"); }}>Restore form</button>}
                          </div>}
                        </div>
                      </td>
                    </tr>;
                  })}</tbody>
                </table>
              </div>
              {filteredForms.length === 0 && (
                <EmptyState
                  title={(tab === "recent" || recentOnly) && viewedForms.length === 0 ? "No recently viewed forms" : forms.length === 0 ? "No forms yet" : "No forms found"}
                  description={(tab === "recent" || recentOnly) && viewedForms.length === 0 ? "Forms you open will appear here." : forms.length === 0 ? "Create your first form to start collecting information." : "Try changing the status, category, or search."}
                  action={forms.length === 0 && status === "open" ? <button className="button button-primary" onClick={onNewForm}>＋ New form</button> : null}
                />
              )}
            </div>
          </div>
        </>
      )}
      {selectedForm && <Modal title={selectedForm.name} onClose={() => setSelectedForm(null)}><div className="form-details"><div><small>STATUS</small><span className={`status-pill ${formStatus(selectedForm) === "open" ? "active" : "inactive"}`}>{({ open: "Open", closed: "Closed", archived: "Archived", deleted: "Recently deleted" })[formStatus(selectedForm)]}</span></div><div><small>CATEGORY</small><span>{selectedForm.category || "Uncategorized"}</span></div><div><small>CREATED ON</small><span>{formatDate(selectedForm.created_at)}</span></div><div className="form-details-description"><small>DESCRIPTION</small><p>{selectedForm.description || "No description provided."}</p></div><div className="modal-actions"><button className="button button-quiet" onClick={() => setSelectedForm(null)}>Close</button></div></div></Modal>}
      {helpOpen && <Modal title="About forms" onClose={() => setHelpOpen(false)}><p className="forms-help-copy">This page lets you review form status and details. Submission analytics, saved-form editing, and automation controls are not available in this build yet.</p><div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setHelpOpen(false)}>Close</button></div></Modal>}
      <footer className="forms-page-footer"><div className="forms-footer-links"><span>Help Center</span><span>Privacy</span><span>Terms</span></div><div className="forms-footer-brand"><b>People</b> management</div></footer>
      <aside className="forms-utility-rail" aria-hidden="true"><span>⌂</span><span>☷</span><span>✉</span><span>⚙</span></aside>
    </section>
  );
}

function ListsPage({ resources, onNewList }) {
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <section className="lists-page">
      <header className="lists-page-heading">
        <h1>Lists</h1>
        <button className="lists-new-button" onClick={onNewList}>New List</button>
      </header>
      {resources.length ? (
        <div className="lists-page-content">
          <div className="lists-resource-grid">
            {resources.map((item) => (
              <article className="resource-card" key={item.id}>
                <div className="resource-card-icon">☷</div>
                <div className="resource-card-copy">
                  <h3>{item.name}</h3>
                  <p>{item.rules?.length || 0} rules · {item.match_mode === "any" ? "Any rule" : "Exact matches"}</p>
                </div>
                <span className="resource-state">{item.include_inactive ? "Includes inactive" : "Active profiles"}</span>
              </article>
            ))}
          </div>
        </div>
      ) : (
        <div className="lists-empty-state">
          <div className="lists-empty-illustration" aria-hidden="true">
            <svg viewBox="0 0 160 140">
              <path d="M80 5c29-2 62 12 70 39 9 30-10 69-37 84-26 15-61 8-87-7C1 106-2 78 7 52 17 24 49 7 80 5Z" fill="#eef8fc" />
              <rect x="45" y="29" width="70" height="88" rx="8" fill="#49a9e5" />
              <path d="M57 39h46a4 4 0 0 1 4 4v63a4 4 0 0 1-4 4H57a4 4 0 0 1-4-4V43a4 4 0 0 1 4-4Z" fill="#fff" />
              <rect x="63" y="20" width="34" height="18" rx="4" fill="#ffc83d" />
              <path d="M73 25v-2a7 7 0 0 1 14 0v2" fill="none" stroke="#ffc83d" strokeWidth="5" strokeLinecap="round" />
              <circle cx="66" cy="58" r="3" fill="#d5e4ec" />
              <rect x="73" y="55" width="27" height="5" rx="2.5" fill="#d5e4ec" />
              <circle cx="66" cy="70" r="3" fill="#d5e4ec" />
              <rect x="73" y="67" width="27" height="5" rx="2.5" fill="#d5e4ec" />
              <circle cx="66" cy="82" r="3" fill="#d5e4ec" />
              <rect x="73" y="79" width="27" height="5" rx="2.5" fill="#d5e4ec" />
              <path d="M91 107V92a3 3 0 0 1 3-3h13Z" fill="#e6eef2" />
            </svg>
          </div>
          <div className="lists-empty-copy">
            <h2>Lists</h2>
            <p>Lists are a powerful way to find groups of people based on their demographics and activity across all Planning Center applications. <button className="lists-help-link" onClick={() => setHelpOpen(true)}>What are lists?</button></p>
            <button className="lists-new-button" onClick={onNewList}>Make a list</button>
          </div>
        </div>
      )}
      <footer className="lists-page-footer">
        <div className="lists-footer-links"><span>Privacy Policy</span><span>Terms of Service</span><span>Help</span></div>
        <span className="lists-footer-brand"><b aria-hidden="true">▣</b> planning center</span>
        <div className="lists-footer-account"><span>Organization</span><span>Account</span></div>
      </footer>
      <aside className="lists-utility-rail" aria-hidden="true"><span>?</span><span>♧</span><span>▣</span><span>▢</span><span>✣</span></aside>
      {helpOpen && <Modal title="About lists" onClose={() => setHelpOpen(false)}><div className="workflow-help-content"><p>Lists help you find and organize people by combining rules such as demographics, membership, and profile activity. Save a list to reuse it as your community changes.</p><button className="button button-primary" onClick={() => setHelpOpen(false)}>Got it</button></div></Modal>}
    </section>
  );
}

function ConditionFieldPicker({ condition, label, onSelect }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef(null);
  const selectedField = listRuleFields.find((field) => field.value === condition.field);
  const visibleFields = listRuleFields.filter((field) =>
    `${field.label} ${field.category}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, [open]);

  return (
    <div className="list-condition-picker" ref={rootRef}>
      <div className="list-condition-picker-control">
        <span aria-hidden="true">⌕</span>
        <input
          aria-label={label}
          aria-expanded={open}
          aria-controls={`${label.replace(/\s+/g, "-")}-options`}
          value={open ? query : selectedField?.label || ""}
          placeholder="Select a condition"
          onFocus={() => { setOpen(true); setQuery(""); }}
          onChange={(event) => { setOpen(true); setQuery(event.target.value); }}
          onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}
        />
        <button type="button" aria-label="Toggle conditions" onMouseDown={(event) => event.preventDefault()} onClick={() => { setOpen((current) => !current); setQuery(""); }}>⌄</button>
      </div>
      {open && <div className="list-condition-menu" id={`${label.replace(/\s+/g, "-")}-options`} role="listbox" aria-label="Available conditions">
        {visibleFields.length ? visibleFields.map((field) => (
          <button
            type="button"
            role="option"
            aria-selected={condition.field === field.value}
            className="list-condition-option"
            key={field.value}
            disabled={field.unavailable}
            title={field.unavailable ? "This field is not available in the current profile data." : field.label}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => { onSelect(field); setOpen(false); setQuery(""); }}
          >
            <span>{field.label}</span><small>{field.category}</small>
          </button>
        )) : <p className="list-condition-empty">No conditions found</p>}
      </div>}
    </div>
  );
}

function ListSubjectPicker({ value, label, onSelect }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const selectedSubject = listRuleSubjects.find((subject) => subject.value === value) || listRuleSubjects[4];

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className="list-subject-picker" ref={rootRef}>
      <button
        type="button"
        className="list-subject-picker-trigger"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{selectedSubject.label}</span><span aria-hidden="true">{open ? "⌃" : "⌄"}</span>
      </button>
      {open && <div className="list-subject-menu" role="listbox" aria-label="Available Planning Center applications">
        {listRuleSubjects.map((subject) => (
          <button
            type="button"
            role="option"
            aria-selected={value === subject.value}
            className="list-subject-option"
            key={subject.value}
            disabled={subject.unavailable}
            title={subject.unavailable ? `${subject.label} filters are not available in this build.` : subject.label}
            onClick={() => { onSelect(subject); setOpen(false); }}
          >
            <span>{subject.label}</span>
            {value === subject.value && <span className="list-subject-check" aria-hidden="true">✓</span>}
          </button>
        ))}
      </div>}
    </div>
  );
}

function ListBuilder({ draft, onChange, onSave, onCancel, busy }) {
  const [helpOpen, setHelpOpen] = useState(false);
  const [aiInfoOpen, setAiInfoOpen] = useState(false);
  const [noticeVisible, setNoticeVisible] = useState(true);
  const [previewCount, setPreviewCount] = useState(null);
  const [previewError, setPreviewError] = useState("");
  const requestSequence = useRef(0);

  const rulesReady = draft.rules.length > 0 && draft.rules.every((rule) =>
    rule.conditions.length > 0 && rule.conditions.every((condition) =>
      condition.field && condition.operator
      && (["is_empty", "is_not_empty"].includes(condition.operator) || String(condition.value || "").trim()),
    ),
  );

  useEffect(() => {
    if (!rulesReady) {
      setPreviewCount(null);
      setPreviewError("");
      return undefined;
    }
    let active = true;
    const requestId = ++requestSequence.current;
    const timer = window.setTimeout(() => {
      api("/lists/preview", {
        method: "POST",
        body: jsonBody({
          rules: draft.rules,
          match_mode: draft.match_mode,
          include_inactive: draft.include_inactive,
        }),
      })
        .then((result) => {
          if (active && requestId === requestSequence.current) {
            setPreviewCount(result.count);
            setPreviewError("");
          }
        })
        .catch((reason) => {
          if (active && requestId === requestSequence.current) setPreviewError(reason.message);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [draft.include_inactive, draft.match_mode, draft.rules, rulesReady]);

  const updateRule = (index, changes) => {
    onChange((current) => ({
      ...current,
      rules: current.rules.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, ...changes } : rule),
    }));
  };
  const addRule = () => onChange((current) => ({
    ...current,
    rules: [...current.rules, { include: true, subject: "people", conditions: [{ field: "", operator: "", value: "" }] }],
  }));
  const removeRule = (index) => onChange((current) => ({
    ...current,
    rules: current.rules.filter((_, ruleIndex) => ruleIndex !== index),
  }));
  const duplicateRule = (index) => onChange((current) => {
    const rules = [...current.rules];
    const rule = rules[index];
    rules.splice(index + 1, 0, { ...rule, conditions: rule.conditions.map((condition) => ({ ...condition })) });
    return { ...current, rules };
  });
  const updateCondition = (ruleIndex, conditionIndex, changes) => onChange((current) => ({
    ...current,
    rules: current.rules.map((rule, index) => index === ruleIndex
      ? { ...rule, conditions: rule.conditions.map((condition, itemIndex) => itemIndex === conditionIndex ? { ...condition, ...changes } : condition) }
      : rule),
  }));
  const addCondition = (ruleIndex) => onChange((current) => ({
    ...current,
    rules: current.rules.map((rule, index) => index === ruleIndex
      ? { ...rule, conditions: [...rule.conditions, { field: "", operator: "", value: "" }] }
      : rule),
  }));
  const removeCondition = (ruleIndex, conditionIndex) => onChange((current) => ({
    ...current,
    rules: current.rules.map((rule, index) => {
      if (index !== ruleIndex) return rule;
      const conditions = rule.conditions.filter((_, itemIndex) => itemIndex !== conditionIndex);
      return { ...rule, conditions: conditions.length ? conditions : [{ field: "", operator: "", value: "" }] };
    }),
  }));

  function renderFieldSelect(ruleIndex, conditionIndex, condition, label) {
    return (
      <ConditionFieldPicker condition={condition} label={label} onSelect={(field) => {
          updateCondition(ruleIndex, conditionIndex, {
            field: field.value,
            operator: listRuleOperators[field.type][0][0],
            value: "",
          });
        }} />
    );
  }

  function renderValueControl(ruleIndex, conditionIndex, condition, field) {
    if (["is_empty", "is_not_empty"].includes(condition.operator)) return null;
    const value = condition.value || "";
    const update = (nextValue) => updateCondition(ruleIndex, conditionIndex, { value: nextValue });
    if (field.type === "gender") {
      return <select aria-label="Rule value" value={value} onChange={(event) => update(event.target.value)}><option value="">Choose gender</option><option>Female</option><option>Male</option><option>Non-binary</option><option>Prefer not to say</option></select>;
    }
    if (field.type === "personType") {
      return <select aria-label="Rule value" value={value} onChange={(event) => update(event.target.value)}><option value="">Choose type</option><option value="adult">Adult</option><option value="child">Child</option></select>;
    }
    if (field.type === "status") {
      return <select aria-label="Rule value" value={value} onChange={(event) => update(event.target.value)}><option value="">Choose status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>;
    }
    if (field.type === "membership") {
      return <select aria-label="Rule value" value={value} onChange={(event) => update(event.target.value)}><option value="">Choose membership type</option><option>Member</option><option>Visitor</option><option>Regular attender</option></select>;
    }
    if (field.type === "maritalStatus") {
      return <select aria-label="Rule value" value={value} onChange={(event) => update(event.target.value)}><option value="">Choose marital status</option><option>Single</option><option>Married</option><option>Widowed</option><option>Divorced</option></select>;
    }
    if (field.type === "boolean") {
      return <select aria-label="Rule value" value={value} onChange={(event) => update(event.target.value)}><option value="">Choose an option</option><option value="true">Yes</option><option value="false">No</option></select>;
    }
    const inputType = ["date", "dateAnyYear"].includes(field.type) ? "date" : field.type === "number" ? "number" : "text";
    return <input aria-label="Rule value" type={inputType} value={value} onChange={(event) => update(event.target.value)} placeholder={field.type === "text" ? "Enter a value" : ""} />;
  }

  return (
    <section className="list-builder" aria-label="Create list">
      <header className="list-builder-heading">
        <input aria-label="List name" value={draft.name} maxLength="140" onChange={(event) => onChange((current) => ({ ...current, name: event.target.value }))} />
      </header>
      <div className="list-builder-body">
        {noticeVisible && <div className="list-builder-notice" role="status">
          <span aria-hidden="true">🎨</span>
          <p>We've refreshed the list building interface to highlight and clarify available settings—check it out below!</p>
          <button type="button" aria-label="Dismiss notice" onClick={() => setNoticeVisible(false)}>×</button>
        </div>}
        <section className="list-builder-rules-intro">
          <h2>Rules and conditions</h2>
          <p>Define who ends up on this list with your criteria below.</p>
        </section>
        <section className="list-results-settings" aria-label="List result settings">
          <h3>Results should show</h3>
          <div className="list-results-controls">
            <div className="list-results-options">
              <select aria-label="Rule match behavior" value={draft.match_mode} onChange={(event) => onChange((current) => ({ ...current, match_mode: event.target.value }))}>
                <option value="all">exact matches</option>
                <option value="any">any matching rule</option>
              </select>
              <label className="list-inactive-option"><input type="checkbox" checked={draft.include_inactive} onChange={(event) => onChange((current) => ({ ...current, include_inactive: event.target.checked }))} /> Include inactive profiles</label>
            </div>
            <p>{draft.match_mode === "all" ? "Your list will include exact matches only." : "Your list will include people who match any of the rules below."}</p>
          </div>
        </section>
        <div className={`list-builder-workspace${draft.rules.length ? " has-rules" : ""}`}>
          {draft.rules.length === 0 ? (
            <div className="list-start-prompt">
              <p>Start your list by adding a rule.</p>
              <button type="button" className="list-add-rule-button" onClick={addRule}>＋ Add rule</button>
              <p className="list-learn-more">New to lists? <button type="button" onClick={() => setHelpOpen(true)}>Learn more.</button></p>
            </div>
          ) : (
            <div className="list-rules-area">
              {draft.rules.map((rule, index) => {
                return (
                  <article className="list-rule-group" key={`rule-${index}`}>
                    <header className="list-rule-heading">
                      <strong>Rule {index + 1}</strong>
                      <div className="list-rule-actions">
                        <button type="button" onClick={() => duplicateRule(index)}>⊞ Duplicate rule</button>
                        <button type="button" className="delete" onClick={() => removeRule(index)}>▣ Delete rule</button>
                      </div>
                    </header>
                    <div className="list-rule-toolbar">
                      <div className="list-rule-inclusion-toggle" role="group" aria-label={`Rule ${index + 1} action`}>
                        <button type="button" className={rule.include ? "selected" : ""} aria-pressed={rule.include} onClick={() => updateRule(index, { include: true })}>Include</button>
                        <button type="button" className={!rule.include ? "selected" : ""} aria-pressed={!rule.include} onClick={() => updateRule(index, { include: false })}>Exclude</button>
                      </div>
                      <ListSubjectPicker
                        label={`Rule ${index + 1} product`}
                        value={rule.subject}
                        onSelect={(subject) => updateRule(index, { subject: subject.value })}
                      />
                      {renderFieldSelect(index, 0, rule.conditions[0], `Select a condition for rule ${index + 1}`)}
                    </div>
                    <div className="list-condition-list">
                      {rule.conditions.map((condition, conditionIndex) => {
                        if (!condition.field && conditionIndex === 0) return null;
                        if (!condition.field) {
                          return (
                            <div className="list-condition-detail" key={`condition-${conditionIndex}`}>
                              {renderFieldSelect(index, conditionIndex, condition, `Select condition ${conditionIndex + 1} for rule ${index + 1}`)}
                              <button type="button" aria-label={`Remove condition ${conditionIndex + 1} from rule ${index + 1}`} onClick={() => removeCondition(index, conditionIndex)}>×</button>
                            </div>
                          );
                        }
                        const field = listRuleFields.find((item) => item.value === condition.field) || listRuleFields[0];
                        return (
                          <div className="list-condition-detail" key={`condition-${conditionIndex}`}>
                            {conditionIndex > 0 && renderFieldSelect(index, conditionIndex, condition, `Select condition ${conditionIndex + 1} for rule ${index + 1}`)}
                            <select aria-label={`Condition operator ${index + 1}-${conditionIndex + 1}`} value={condition.operator} onChange={(event) => updateCondition(index, conditionIndex, { operator: event.target.value, value: "" })}>
                              {listRuleOperators[field.type].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                            </select>
                            {renderValueControl(index, conditionIndex, condition, field)}
                            <button type="button" aria-label={`Remove condition ${conditionIndex + 1} from rule ${index + 1}`} onClick={() => removeCondition(index, conditionIndex)}>×</button>
                          </div>
                        );
                      })}
                    </div>
                    <button type="button" className="list-add-condition-button" onClick={() => addCondition(index)}>＋ Add condition</button>
                  </article>
                );
              })}
              <button type="button" className="list-add-rule-button" onClick={addRule}>＋ Add rule</button>
              {rulesReady && <p className={`list-preview-count${previewError ? " has-error" : ""}`} role="status">{previewError || (previewCount === null ? "Checking matching profiles…" : `${previewCount} ${previewCount === 1 ? "person" : "people"} match these rules`)}</p>}
            </div>
          )}
          <button type="button" className="list-ai-pill" onClick={() => setAiInfoOpen(true)}>✣ Create list rules with AI</button>
        </div>
        <div className="list-builder-actions">
          <span className="list-builder-spacer" />
          <button type="button" className="list-cancel-button" onClick={onCancel}>Cancel</button>
          <button type="button" className="list-save-button" disabled={busy || !draft.name.trim() || !rulesReady && draft.rules.length > 0} onClick={() => onSave(draft)}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
      <footer className="list-builder-page-footer">
        <div className="lists-footer-links"><span>Privacy Policy</span><span>Terms of Service</span><span>Help</span></div>
        <span className="lists-footer-brand"><b aria-hidden="true">▣</b> planning center</span>
        <div className="lists-footer-account"><span>Organization</span><span>Account</span></div>
      </footer>
      <aside className="list-builder-utility-rail" aria-hidden="true"><span>?</span><span>♧</span><span>▣</span><span>▢</span><span>✣</span></aside>
      {helpOpen && <Modal title="About lists" onClose={() => setHelpOpen(false)}><div className="workflow-help-content"><p>Lists are saved groups of people based on rules you choose. Add one or more rules, then choose whether people must match every rule or any rule. Your list updates as profiles change.</p><button className="button button-primary" onClick={() => setHelpOpen(false)}>Got it</button></div></Modal>}
      {aiInfoOpen && <Modal title="AI list rules" onClose={() => setAiInfoOpen(false)}><div className="workflow-help-content"><p>AI-generated rules aren’t connected in this local build yet. You can create and preview your list rules with the Add rule button.</p><button className="button button-primary" onClick={() => { setAiInfoOpen(false); if (!draft.rules.length) addRule(); }}>Add a rule</button></div></Modal>}
    </section>
  );
}

function WorkflowsPage({ resources, onNewWorkflow }) {
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <section className="workflows-page">
      <header className="workflows-page-heading">
        <h1>Workflows</h1>
        {resources.length > 0 && <button className="button button-primary workflow-new-button" onClick={onNewWorkflow}>New workflow</button>}
      </header>
      {resources.length ? (
        <div className="workflows-content">
          <div className="resource-grid">{resources.map((workflow) => <article className="resource-card" key={workflow.id}><div className="resource-card-icon">⇢</div><div className="resource-card-copy"><h3>{workflow.name}</h3><p>{workflow.category || "Created for your community"}</p></div></article>)}</div>
        </div>
      ) : (
        <div className="workflows-empty-state">
          <div className="workflow-illustration" aria-hidden="true">
            <div className="workflow-illustration-card">
              <span><i /></span><b />
              <span><i /></span><b />
            </div>
          </div>
          <div className="workflows-empty-copy">
            <h2>Workflows</h2>
            <p>Workflows help you guide the people in your church through processes so nobody falls through the cracks. Use workflows to walk people through steps to become a member, or follow up with visitors and people interested in volunteering.</p>
            <p>Workflows appear here after you create them. <button className="workflow-help-link" onClick={() => setHelpOpen(true)}>What are workflows?</button></p>
            <button className="button button-primary workflow-new-button" onClick={onNewWorkflow}>New workflow</button>
          </div>
        </div>
      )}
      {helpOpen && <Modal title="What are workflows?" onClose={() => setHelpOpen(false)}><div className="workflow-help-content"><p>Workflows organize follow-up into clear steps. Add people to a workflow, move them through each step, and keep track of what needs attention next.</p><button className="button button-primary" onClick={() => setHelpOpen(false)}>Got it</button></div></Modal>}
    </section>
  );
}

function EmptyState({ title, description, action }) {
  return <div className="empty-state"><div className="empty-graphic"><span>✦</span><i>▤</i></div><h3>{title}</h3><p>{description}</p>{action}</div>;
}

function PersonModal({ person, onClose, onSubmit, busy }) {
  return (
    <Modal title={person ? "Edit profile" : "Add a person"} onClose={onClose} wide>
      <form className="modal-form" onSubmit={onSubmit}>
        <div className="form-grid">
          <label>First name<input name="first_name" required defaultValue={person?.first_name || ""} maxLength="100" /></label>
          <label>Last name<input name="last_name" required defaultValue={person?.last_name || ""} maxLength="100" /></label>
          <label>Preferred name<input name="nickname" defaultValue={person?.nickname || ""} /></label>
          <label>Email address<input name="email" type="email" defaultValue={person?.email || ""} /></label>
          <label>Phone number<input name="phone" type="tel" defaultValue={person?.phone || ""} /></label>
          <label>Gender<select name="gender" defaultValue={person?.gender || ""}><option value="">Select gender</option><option>Female</option><option>Male</option><option>Non-binary</option><option>Prefer not to say</option></select></label>
          <label>Birthdate<input name="birthdate" type="date" defaultValue={person?.birthdate || ""} /></label>
          <label>Anniversary<input name="anniversary" type="date" defaultValue={person?.anniversary || ""} /></label>
          <label>Membership type<select name="membership_type" defaultValue={person?.membership_type || ""}><option value="">Unassigned</option><option>Member</option><option>Visitor</option><option>Regular attender</option></select></label>
          <label>Marital status<select name="marital_status" defaultValue={person?.marital_status || ""}><option value="">Select status</option><option>Single</option><option>Married</option><option>Widowed</option><option>Divorced</option></select></label>
          <label>Street address<input name="street_line_1" defaultValue={person?.addresses?.find((item) => item.is_primary)?.street_line_1 || ""} /></label>
          <label>City<input name="city" defaultValue={person?.addresses?.find((item) => item.is_primary)?.city || ""} /></label>
          <label>Profile status<select name="status" defaultValue={person?.status || "active"}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
          <label className="checkbox-field"><input name="is_child" type="checkbox" defaultChecked={person?.is_child || false} /> This person is a child</label>
        </div>
        <div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? "Saving…" : person ? "Save changes" : "Create profile"}</button></div>
      </form>
    </Modal>
  );
}

function NoteModal({ onClose, onSubmit, busy }) {
  return <Modal title="New note" onClose={onClose}><form className="modal-form" onSubmit={onSubmit}><label>Category<select name="category" defaultValue="General"><option>General</option><option>Pastoral care</option><option>Follow-up</option></select></label><label>Date<input name="display_date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} /></label><label>Note<textarea name="body" required rows="6" placeholder="Write a note about this person…" maxLength="10000" /></label><p className="form-hint">Notes are stored with this profile and can be viewed by your team.</p><div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? "Saving…" : "Create note"}</button></div></form></Modal>;
}

function HouseholdModal({ people, onClose, onSubmit, busy }) {
  return <Modal title="Create household" onClose={onClose}><form className="modal-form" onSubmit={onSubmit}><label>Household name<input name="name" required maxLength="180" placeholder="e.g. The Martin family" /></label><fieldset className="member-picker"><legend>Add people</legend>{people.map((person) => <label className="member-option" key={person.id}><input name="member_ids" type="checkbox" value={person.id} /><Avatar name={person.full_name} small /><span>{person.full_name}<small>{person.email || "No email"}</small></span></label>)}{!people.length && <p className="muted">Add people to your directory before creating a household.</p>}</fieldset><p className="form-hint">The first selected person will be marked as primary contact.</p><div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? "Saving…" : "Create household"}</button></div></form></Modal>;
}

function ResourceModal({ page, onClose, onSubmit, busy }) {
  const name = page === "lists" ? "List" : page === "forms" ? "Form" : "Workflow";
  return <Modal title={`New ${name.toLowerCase()}`} onClose={onClose}><form className="modal-form" onSubmit={onSubmit}><label>{name} name<input name="name" required maxLength="140" placeholder={`${name} name`} /></label><label>Description<textarea name="description" rows="3" placeholder="What is this for?" /></label><label>Category<input name="category" placeholder="Optional category" /></label><div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? "Creating…" : `Create ${name.toLowerCase()}`}</button></div></form></Modal>;
}

export default App;
