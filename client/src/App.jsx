import { useCallback, useEffect, useRef, useState } from "react";
import { api, minutesToTime, timeToMinutes } from "./api.js";
import ParkingMap from "./components/ParkingMap.jsx";
import { sparkLogo } from "./assets/sparkLogo.js";
import { heroCarImage } from "./assets/heroCar.js";
import { tandemParking } from "./assets/tandemParking.js";
import QRCode from "qrcode";

const emptyState = {
  counts: { total: 0, available: 0, booked: 0, held: 0 },
  slots: [],
  bookings: [],
  log: [],
  storage: "memory",
};

export default function App() {
  const [page, setPage] = useState(() => {
    return window.location.pathname === "/book" ? "booking" : "landing";
  });
  const [state, setState] = useState(emptyState);
  const [error, setError] = useState("");
  const [session, setSession] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("spark-session") || "null");
    } catch {
      return null;
    }
  });
  const ownsBooking = (booking) =>
    Boolean(
      booking &&
        ((allocated && booking.id === allocated.id) ||
          (session &&
            (booking.contact === session.phone ||
              (session.vehicle &&
                booking.vehicle.replace(/[\s-]/g, "") ===
                  session.vehicle.replace(/[\s-]/g, ""))))),
    );
  const isAdmin =
    session?.role === "manager" ||
    session?.role === "admin" ||
    session?.role === "gate-a" ||
    session?.role === "gate-b";
  const [floor, setFloor] = useState("G");
  const [selected, setSelected] = useState(null);
  const [allocated, setAllocated] = useState(null);
  const [suggestion, setSuggestion] = useState(null);
  const [toast, setToast] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await api.state();
      setState(next);
      setSelected((current) =>
        current ? next.slots.find((slot) => slot.id === current.id) || current : current,
      );
    } catch {
      setError("Cannot reach the SPARK server. Start it with npm run dev:server.");
    }
  }, []);

  useEffect(() => {
    if (isAdmin && page !== "map") setPage("map");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 8000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!allocated) return;
    const current = state.bookings.find((booking) => booking.id === allocated.id);
    if (current && current.slotId !== allocated.slotId) {
      setAllocated((previous) => ({ ...previous, slotId: current.slotId }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.bookings]);

  function goHome() {
    if (isAdmin) { setPage("map"); return; }
    setPage("landing");
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  }

  function go(nextPage) {
    setError("");
    if (isAdmin && nextPage !== "map" && nextPage !== "login") {
      setPage("map");
      return;
    }
    if (!session && nextPage === "booking") {
      setPage("login");
      return;
    }
    if (session?.role === "driver" && nextPage === "login") {
      setPage("booking");
      return;
    }
    setPage(nextPage);
  }

  async function handleBook(form) {
    setError("");
    try {
      const result = await api.book(form, session?.token);
      setState(result.state);
      setAllocated(result.booking);
      setFloor(result.slot.floor);
      setSelected(result.state.slots.find((slot) => slot.id === result.slot.id));
      setConfirmation({ booking: result.booking, slot: result.slot, ticket: result.ticket });
      setToast(
        result.booking.status === "held"
          ? `Slot ${result.slot.code} held for 5 minutes`
          : `Booking confirmed · Slot ${result.slot.code}`,
      );
    } catch (err) {
      if (err.data?.state) setState(err.data.state);
      setError(err.message);
    }
  }

  async function bookingAction(action, booking) {
    setError("");
    try {
      const result = await action(booking.id, booking.vehicle);
      setState(result.state);
      setSelected(result.state.slots.find((slot) => slot.id === booking.slotId));
      if (allocated?.id === booking.id && action === api.release) setAllocated(null);
    } catch (err) {
      if (err.data?.state) setState(err.data.state);
      setError(err.message);
    }
  }

  async function handleRevise(booking, earliest, latest) {
    setError("");
    setSuggestion(null);
    try {
      const result = await api.revise(booking.id, { earliest, latest, vehicle: booking.vehicle });
      setState(result.state);
      setSelected(result.state.slots.find((slot) => slot.id === booking.slotId));
      if (result.blocked) {
        setError(
          result.suggestion
            ? `Blocked pair flagged. Suggested replacement: ${result.suggestion.toSlot.floorLabel} ${result.suggestion.toSlot.code}.`
            : "Blocked pair flagged. No replacement bay is currently available.",
        );
        setSuggestion(result.suggestion);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleMove() {
    if (!suggestion) return;
    try {
      const result = await api.move(suggestion.bookingId, suggestion.toSlot.id);
      setState(result.state);
      setFloor(suggestion.toSlot.floor);
      setSelected(result.state.slots.find((slot) => slot.id === suggestion.toSlot.id));
      setAllocated((current) =>
        current && current.id === suggestion.bookingId
          ? { ...current, slotId: suggestion.toSlot.id }
          : current,
      );
      setSuggestion(null);
      setError("");
      setToast(`Moved to Slot ${suggestion.toSlot.code}`);
      setTimeout(() => setToast(""), 4200);
    } catch (err) {
      setError(err.message);
    }
  }

  async function adminRemoveBooking(booking) {
    if (!window.confirm(`Remove booking for ${booking.vehicle}?`)) return;
    try {
      const result = await api.adminRemove(booking.id);
      setState(result.state);
      setSelected(null);
      if (allocated?.id === booking.id) setAllocated(null);
      setToast(`Removed booking ${booking.vehicle}`);
      setTimeout(() => setToast(""), 4200);
    } catch (err) {
      setError(err.message);
    }
  }

  if (page === "map") {
    return (
      <main className="mapPage">
        <ParkingMap
          state={state}
          floor={floor}
          setFloor={setFloor}
          selected={selected}
          setSelected={setSelected}
          allocatedId={allocated?.slotId}
          allocatedIds={state.slots
            .filter((slot) => ownsBooking(slot.booking))
            .map((slot) => slot.id)}
        >
          {selected?.booking && ownsBooking(selected.booking) && (
            <SlotActions
              booking={selected.booking}
              suggestion={suggestion}
              onConfirm={() => bookingAction(api.confirm, selected.booking)}
              onRelease={() => bookingAction(api.release, selected.booking)}
              onRevise={handleRevise}
              onMove={handleMove}
            />
          )}
          {selected?.booking &&
            session?.role !== "manager" &&
            session?.role !== "admin" &&
            !ownsBooking(selected.booking) && (
            <p className="ownerNote">
              Booked by another driver. Only they can revise or release this slot.
            </p>
          )}
          {selected?.booking &&
            (session?.role === "manager" || session?.role === "admin") && (
              <div className="adminPopupActions">
                <button
                  type="button"
                  className="adminRemoveButton"
                  onClick={() => adminRemoveBooking(selected.booking)}
                >
                  Remove booking (Admin)
                </button>
              </div>
            )}
          {error && <div className="inlineError">{error}</div>}
        </ParkingMap>
        {toast && (
          <div className="bookingToast">
            <span className="toastCheck">✓</span> {toast}
          </div>
        )}
        {!isAdmin && (
          <button type="button" className="backButton" onClick={() => go("booking")}>
            ← Booking
          </button>
        )}
        {session && (
          <button
            type="button"
            className="mapLogoutButton"
            onClick={async () => {
              try { await api.logout(session.token); } catch {}
              setSession(null);
              localStorage.removeItem("spark-session");
              setPage("landing");
            }}
          >
            {session.name} · Logout
          </button>
        )}
      </main>
    );
  }

  return (
    <main>
      <header className={`siteHeader ${scrolled ? "island" : ""}`}>
        <button type="button" className="logo" onClick={goHome} aria-label="Spark home">
          <img src={sparkLogo} alt="Spark" className="logoImg" />
        </button>
        <nav>
          {!isAdmin && (
            <button type="button" onClick={() => go(session ? "mybookings" : "login")}>View your bookings</button>
          )}
          <button type="button" onClick={() => go("map")}>Live map</button>
          <button type="button" onClick={() => go("login")}>
            {session ? session.name : "Login"}
          </button>
          {session && (
            <button
              type="button"
              onClick={async () => {
                try { await api.logout(session.token); } catch {}
                setSession(null);
                localStorage.removeItem("spark-session");
                go("landing");
              }}
            >
              Logout
            </button>
          )}
          {!isAdmin && (
            <button type="button" className="primary small" onClick={() => go("booking")}>
              Book a slot
            </button>
          )}
        </nav>
      </header>

      {error && <div className="pageError">{error}</div>}

      {page === "landing" && (
        <Landing state={state} go={go} goHome={goHome} />
      )}
      {page === "login" && (
        <Login
          onLogin={(nextSession) => {
            setSession(nextSession);
            localStorage.setItem("spark-session", JSON.stringify(nextSession));
            const adminRole = ["manager", "admin", "gate-a", "gate-b"].includes(
              nextSession.role,
            );
            setPage(adminRole ? "map" : "booking");
          }}
        />
      )}
      {page === "mybookings" && (
        <MyBookings
          state={state}
          session={session}
          onView={(slot) => {
            setFloor(slot.floor);
            setSelected(slot);
            setPage("map");
          }}
          go={go}
          onRelease={async (booking) => {
            await act(api.release, booking);
          }}
        />
      )}
      {page === "booking" && !session && (
        <section className="formPage">
          <div className="card formCard">
            <h1>Login to book</h1>
            <p className="muted">You need an account before booking a parking slot.</p>
            <button type="button" className="primary wide" onClick={() => go("login")}>
              Login / Sign up
            </button>
          </div>
        </section>
      )}
      {page === "booking" && session && (
        <Booking
          state={state}
          session={session}
          onBook={handleBook}
          go={go}
          onReset={async () => {
            const result = await api.reset();
            setState(result.state);
            setAllocated(null);
            setSelected(null);
          }}
        />
      )}

      {confirmation && (
        <BookingConfirmation
          confirmation={confirmation}
          onViewMap={() => {
            setConfirmation(null);
            setPage("map");
          }}
          onClose={() => setConfirmation(null)}
        />
      )}
    </main>
  );
}

function BookingConfirmation({ confirmation, onViewMap, onClose }) {
  const { booking, slot, ticket } = confirmation;
  const held = booking.status === "held";
  const [ticketImage, setTicketImage] = useState("");
  useEffect(() => {
    if (!ticket?.payload) return;
    QRCode.toDataURL(ticket.payload, {
      width: 560,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    }).then(setTicketImage);
  }, [ticket?.payload]);
  return (
    <div className="confirmOverlay" role="dialog" aria-modal="true">
      <div className="confirmCard confirmRect">
        <button
          type="button"
          className="confirmClose"
          onClick={onClose}
          aria-label="Close booking confirmation"
        >
          ×
        </button>
        <div className="confirmLeft">
          <div className="confirmRings confirmRingsSmall">
            <span className="ring ring1" />
            <span className="ring ring2" />
            <svg className="confirmCheck" viewBox="0 0 96 96" aria-hidden="true">
              <circle cx="48" cy="48" r="42" />
              <path d="M30 50 L43 63 L68 36" />
            </svg>
          </div>
          <h2>{held ? "Slot held" : "Booking confirmed"}</h2>
          <p className="muted">
            Lane Zone {slot.zone} · Bay <b>{slot.code}</b> · {slot.floorLabel}
            <br />
            {booking.vehicle} · Gate {booking.gate}
            <br />
            {booking.bookingDate || "Today"} · Departure{" "}
            {minutesToTime(booking.earliest)}–{minutesToTime(booking.latest)}
          </p>
          <ul className="confirmSteps">
            <li><span>✓</span> Request received at Gate {booking.gate}</li>
            <li><span>✓</span> Tightest safe slot allocated</li>
            <li><span>✓</span> {held ? "Hold timer started" : "Gate volunteer notified"}</li>
          </ul>
          <div className="showBookingNote">
            To show your booking, click <b>Live map</b>. Your bay is green.
          </div>
          <button type="button" className="primary wide" onClick={onViewMap}>
            Live map — show my booking
          </button>
        </div>
        {ticketImage && (
          <div className="ticketQr confirmRight">
            <img src={ticketImage} alt="Your Spark booking ticket QR code" />
            <p>
              <b>Your entry ticket.</b> Screenshot or save it. Show this QR
              at the gate.
            </p>
            <a
              className="secondary small ticketDownload"
              href={ticketImage}
              download={`spark-ticket-${slot.code}.png`}
            >
              Save ticket QR
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

function RollingNumber({ value, active }) {
  const digits = String(value).split("");
  return (
    <span className="rollingNumber" aria-label={String(value)}>
      {digits.map((digit, index) => (
        <span className="digitWindow" key={index}>
          <span
            className="digitColumn"
            style={{
              transform: `translateY(-${active ? Number(digit) : 0}em)`,
              transitionDelay: `${index * 120}ms`,
            }}
          >
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <span key={n}>{n}</span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

function StatsStrip({ state }) {
  const ref = useRef(null);
  const [active, setActive] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setActive(true);
          observer.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const stats = [
    [state.counts.available, "Slots available"],
    [state.counts.booked, "Cars parked"],
    [576, "Total slots"],
    [15, "Minute safety margin"],
  ];
  return (
    <section className="statsStrip" ref={ref}>
      {stats.map(([value, label]) => (
        <div className="statItem" key={label}>
          <b>
            <RollingNumber value={value} active={active} />
          </b>
          <span>{label}</span>
        </div>
      ))}
    </section>
  );
}

function Landing({ state, go, goHome }) {
  return (
    <>
      <section className="hero2">
        <div className="heroCopy">
          <h1>Festival Parking Made Easy</h1>
          <p className="lead">
            Book online by departure time. SPARK assigns the tightest safe
            slot, so no driver gets trapped behind another car.
          </p>

          <div className="heroActions">
            <button type="button" className="primary heroCta" onClick={() => go("booking")}>
              Book a slot
            </button>
            <button type="button" className="secondary heroCta" onClick={() => go("map")}>
              Explore live map
            </button>
          </div>
          <p className="heroNote">
            3 floors · Zones A–F · Gate A and Gate B synced live
          </p>
        </div>

        <div className="heroVisual" aria-label="Real car parked in an allocated slot, top view">
          <img
            className="heroCar"
            src={heroCarImage}
            alt="White car parked in a marked slot, seen from above"
          />
        </div>
      </section>

      <StatsStrip state={state} />

      <section className="featureStrip">
        <article>
          <h3>Tightest Safe Fit</h3>
          <p>Front bays go only to drivers who leave before the rear car needs exit.</p>
        </article>
        <article>
          <h3>Reserved Space</h3>
          <p>Your slot is held for you, with a live map and card beside your car.</p>
        </article>
        <article>
          <h3>Both Gates Synced</h3>
          <p>Gate A and Gate B share one state. The same slot is never given twice.</p>
        </article>
      </section>

      <section className="stepsSection">
        <h2>How it works</h2>
        <div className="cardGrid">
          <article><span>1</span><h3>Book by departure time</h3><p>Enter arrival, earliest and latest departure, vehicle number and gate.</p></article>
          <article><span>2</span><h3>Get your ticket QR</h3><p>SPARK assigns the tightest safe bay and gives you a one-time entry ticket.</p></article>
          <article><span>3</span><h3>Scan at the gate</h3><p>Volunteer scans your ticket, checks you in, and directs you to your bay on the live map.</p></article>
        </div>
      </section>

      <section className="landingSplit">
        <div>
          <p className="landingEyebrow">Why departure time matters</p>
          <h2>No car gets trapped.</h2>
          <p>
            In a festival ground, cars park nose-to-tail in lanes. If the
            front car stays late, the rear car cannot leave. SPARK checks
            every front and rear pair before assigning a bay, with a
            15-minute exit allowance, so the car that leaves first is
            always in front.
          </p>
          <ul className="landingList">
            <li>Tightest safe fit, not random allocation</li>
            <li>Departure revision with blocked-pair warning</li>
            <li>Volunteer-approved move if your plan changes</li>
            <li>No-show bays auto-released for the waitlist</li>
          </ul>
        </div>
        <div className="tandemCard">
          <img src={tandemParking} alt="Tandem parking: front car asks when the rear car plans to leave" />
          <div className="tandemCaption">
            <span>TANDEM PARKING</span>
            <b>Good morning! When do you plan on leaving today?</b>
            <p>Spark asks this at booking, so the front car always leaves first.</p>
          </div>
        </div>
      </section>

      <section className="stepsSection">
        <h2>Three floors, one live map</h2>
        <div className="cardGrid">
          <article><span>G</span><h3>Festival Ground</h3><p>Grey asphalt, vertical, angled and horizontal zones with a central wall.</p></article>
          <article><span>1</span><h3>Office Deck</h3><p>Warm deck, planter divider and accessible bays near entry.</p></article>
          <article><span>2</span><h3>Rooftop Deck</h3><p>Open-sky deck, solar canopy divider and EV bays.</p></article>
        </div>
      </section>

      <section className="faqSection">
        <h2>Questions</h2>
        {[
          ["Can I choose my own bay?", "No. SPARK assigns the safest bay for your departure window so nobody gets trapped."],
          ["What if my departure time changes?", "Revise it from your slot card. If it blocks another car, SPARK suggests a replacement bay for volunteer approval."],
          ["What if my phone dies at the gate?", "The volunteer can check you in manually by vehicle number, with the same verification."],
          ["What happens if I never arrive?", "Your bay is auto-released after your departure window so the waitlist can use it."],
        ].map(([question, answer]) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>

      <section className="landingCta">
        <h2>Park by departure time, not by luck.</h2>
        <button type="button" className="primary heroCta" onClick={() => go("booking")}>
          Book a slot
        </button>
      </section>

      <footer className="landingFooter">
        <button type="button" className="logo" onClick={goHome} aria-label="Spark home, back to top"><img src={sparkLogo} alt="Spark" className="logoImg footerLogo" /></button>
        <span>Smart Parking Allocator · Team KataChamach · CODEATHON, PVG Tech Fiesta</span>
      </footer>
    </>
  );
}

function Login({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [role, setRole] = useState("driver");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setAuthError("");
    setBusy(true);
    try {
      const result =
        mode === "register"
          ? await api.register({ name, phone, vehicle, password, role })
          : await api.login({ phone, password });
      onLogin({ ...result.user, token: result.token });
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="formPage">
      <form className="card formCard" onSubmit={submit}>
        <h1>{mode === "register" ? "Create account" : "Welcome back"}</h1>
        <p className="muted">
          {mode === "register"
            ? "One account for booking, ticket QR and faster check-in."
            : "Login with your phone number and password."}
        </p>
        <div className="authTabs">
          <button type="button" className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>
            Login
          </button>
          <button type="button" className={mode === "register" ? "on" : ""} onClick={() => setMode("register")}>
            Sign up
          </button>
        </div>
        {mode === "register" && (
          <>
            <label>
              Full name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" required />
            </label>
            {
              <label>
                Vehicle number
                <input value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="MH12-AB-1234" />
              </label>
            }
          </>
        )}
        <label>
          Phone number
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9876543210" required />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 6 characters"
            required
          />
        </label>
        {authError && <div className="inlineError">{authError}</div>}
        <button type="submit" className="primary wide" disabled={busy}>
          {busy ? "Please wait…" : mode === "register" ? "Create account" : "Login"}
        </button>
        <button
          type="button"
          className="secondary wide"
          onClick={() => {
            setMode("register");
            setName("Parth Mangire");
            setPhone("9876543210");
            setVehicle("MH12-AB-1234");
            setPassword("spark123");
            setRole("driver");
          }}
        >
          Autofill demo account
        </button>
      </form>
    </section>
  );
}

function MyBookings({ state, session, onView, go, onRelease }) {
  if (!session) {
    return (
      <section className="formPage">
        <div className="card formCard">
          <h1>Login to view bookings</h1>
          <p className="muted">Your bookings are linked to your account.</p>
          <button type="button" className="primary wide" onClick={() => go("login")}>
            Login / Sign up
          </button>
        </div>
      </section>
    );
  }
  const mine = state.slots.filter(
    (slot) =>
      slot.booking &&
      (slot.booking.contact === session.phone ||
        (session.vehicle &&
          slot.booking.vehicle.replace(/[\s-]/g, "") ===
            session.vehicle.replace(/[\s-]/g, ""))),
  );
  return (
    <section className="myBookingsPage">
      <h1>Your bookings</h1>
      <p className="muted">Bookings for {session.name} · {session.phone}</p>
      {mine.length === 0 && (
        <div className="card formCard">
          <p>No active bookings yet.</p>
          <button type="button" className="primary wide" onClick={() => go("booking")}>
            Book a slot
          </button>
        </div>
      )}
      <div className="myBookingsGrid">
        {mine.map((slot) => (
          <article className="myBookingCard" key={slot.id}>
            <p className="adminEyebrow">{slot.booking.status}</p>
            <h2>Bay {slot.code} · {slot.floorLabel}</h2>
            <p>
              {slot.booking.bookingDate || "Today"} · Arrival{" "}
              {slot.booking.arrival != null ? minutesToTime(slot.booking.arrival) : "—"}
              <br />
              Departure {minutesToTime(slot.booking.earliest)}–
              {minutesToTime(slot.booking.latest)} · Gate {slot.booking.gate}
              <br />
              {slot.booking.vehicle}
            </p>
            <button type="button" className="primary wide" onClick={() => onView(slot)}>
              Live map — show my booking
            </button>
            <button
              type="button"
              className="adminRemoveButton"
              style={{ width: "100%", marginTop: 12 }}
              onClick={() => {
                if (window.confirm(`Release booking for Bay ${slot.code}?`)) {
                  onRelease(slot.booking);
                }
              }}
            >
              Release booking
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

function Booking({ state, session, onBook, go, onReset }) {
  const [vehicle, setVehicle] = useState(session?.vehicle || "");
  const [driverName, setDriverName] = useState(session?.name || "");
  const [contact, setContact] = useState(session?.phone || "");
  const [gate, setGate] = useState(session?.role === "gate-b" ? "B" : "A");
  const [floor, setFloor] = useState("any");
  const [bookingDate, setBookingDate] = useState(
    () => new Date().toISOString().slice(0, 10),
  );
  const [arrival, setArrival] = useState("12:30");
  const [earliest, setEarliest] = useState("13:30");
  const [latest, setLatest] = useState("14:30");
  const [errors, setErrors] = useState({});

  function validate() {
    const next = {};
    const cleanVehicle = vehicle.trim().toUpperCase().replace(/[\s-]/g, "");
    if (!/^[A-Za-z][A-Za-z .'-]{2,}$/.test(driverName.trim()))
      next.driverName = "Enter a valid driver name (letters only).";
    const cleanPhone = contact.replace(/[\s-]/g, "");
    if (cleanPhone && !/^(\+91)?[6-9][0-9]{9}$/.test(cleanPhone))
      next.contact = "Enter a valid 10-digit phone number.";
    if (!/^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}$/.test(cleanVehicle))
      next.vehicle = "Enter a valid vehicle number like MH12-AB-1234.";
    if (!bookingDate) next.bookingDate = "Select a booking date.";
    else if (bookingDate < new Date().toISOString().slice(0, 10))
      next.bookingDate = "Booking date cannot be in the past.";
    if (timeToMinutes(arrival) >= timeToMinutes(earliest))
      next.arrival = "Arrival must be before earliest departure.";
    if (timeToMinutes(earliest) > timeToMinutes(latest))
      next.latest = "Latest departure must be after earliest departure.";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function submit(mode) {
    if (!validate()) return;
    onBook({
      vehicle,
      driverName,
      contact,
      gate,
      floor,
      mode,
      bookingDate,
      arrival: timeToMinutes(arrival),
      earliest: timeToMinutes(earliest),
      latest: timeToMinutes(latest),
    });
  }

  return (
    <section className="bookingPage">
      <form
        noValidate
        className="bookingCard"
        onSubmit={(event) => {
          event.preventDefault();
          submit("confirm");
        }}
      >
        <div className="bookingCardHead">
          <div>
            <h1>Driver information</h1>
            <p>SPARK picks the tightest safe fit for your departure window.</p>
          </div>
          <button
            type="button"
            className="autofillButton"
            onClick={() => {
              setDriverName("Parth Mangire");
              setContact("9876543210");
              setVehicle("MH12-AB-1234");
              setGate("A");
              setFloor("any");
              setBookingDate(new Date().toISOString().slice(0, 10));
              setArrival("12:30");
              setEarliest("13:30");
              setLatest("14:30");
              setErrors({});
            }}
          >
            Autofill demo data
          </button>
        </div>

        <div className="bookingCardBody">
          <h2>Basic information</h2>
          <div className="twoCol">
            <label>
              Driver name <span className="req">*</span>
              <input required value={driverName} onChange={(event) => setDriverName(event.target.value)} placeholder="Enter driver name" />
              {errors.driverName && <small className="fieldError">{errors.driverName}</small>}
            </label>
            <label>
              Phone
              <input value={contact} onChange={(event) => setContact(event.target.value)} placeholder="Enter phone" />
              {errors.contact && <small className="fieldError">{errors.contact}</small>}
            </label>
          </div>
          <div className="twoCol">
            <label>
              Vehicle number <span className="req">*</span>
              <input required value={vehicle} onChange={(event) => setVehicle(event.target.value)} placeholder="MH12-AB-1234" />
              {errors.vehicle && <small className="fieldError">{errors.vehicle}</small>}
            </label>
            <label>
              Gate <span className="req">*</span>
              <select value={gate} onChange={(event) => setGate(event.target.value)}>
                <option value="A">Gate A</option>
                <option value="B">Gate B</option>
              </select>
            </label>
          </div>

          <h2 className="bookingSectionGap">Parking details</h2>
          <div className="twoCol">
            <label>
              Floor preference
              <select value={floor} onChange={(event) => setFloor(event.target.value)}>
                <option value="any">Any floor</option>
                <option value="G">Ground</option>
                <option value="F1">Floor 1</option>
                <option value="F2">Floor 2</option>
              </select>
            </label>
            <label>
              Booking date <span className="req">*</span>
              <input
                required
                type="date"
                value={bookingDate}
                min={new Date().toISOString().slice(0, 10)}
                onChange={(event) => setBookingDate(event.target.value)}
              />
              {errors.bookingDate && <small className="fieldError">{errors.bookingDate}</small>}
            </label>
          </div>
          <div className="twoCol">
            <label>
              Arrival time <span className="req">*</span>
              <input required type="time" value={arrival} onChange={(event) => setArrival(event.target.value)} />
              {errors.arrival && <small className="fieldError">{errors.arrival}</small>}
            </label>
            <label>
              Earliest departure <span className="req">*</span>
              <input required type="time" value={earliest} onChange={(event) => setEarliest(event.target.value)} />
            </label>
          </div>
          <div className="twoCol">
            <label>
              Latest departure <span className="req">*</span>
              <input required type="time" value={latest} onChange={(event) => setLatest(event.target.value)} />
              {errors.latest && <small className="fieldError">{errors.latest}</small>}
            </label>
          </div>
        </div>

        <div className="bookingCardFoot">
          <span className="footNote">
            ⓘ Fill all fields that have asterisk.
            <span
              className="infoIcon"
              title="SPARK keeps a 15 minute exit allowance between front and rear cars so nobody gets trapped."
              aria-label="15 minute exit allowance information"
            >
              i
            </span>
            <span className="infoText">15 min exit allowance applied</span>
          </span>
          <div className="footActions">
            <button type="button" className="cancelButton" onClick={() => go("landing")}>
              Cancel
            </button>
            <button type="submit" className="saveButton">
              Allocate bay
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}

function SlotActions({ booking, suggestion, onConfirm, onRelease, onRevise, onMove }) {
  const [earliest, setEarliest] = useState(minutesToTime(booking.earliest));
  const [latest, setLatest] = useState(minutesToTime(booking.latest));
  useEffect(() => {
    setEarliest(minutesToTime(booking.earliest));
    setLatest(minutesToTime(booking.latest));
  }, [booking.id, booking.earliest, booking.latest]);

  return (
    <div className="slotActions">
      {booking.status === "held" && (
        <button type="button" className="primary small" onClick={onConfirm}>
          Confirm hold
        </button>
      )}
      <label>
        Earliest
        <input type="time" value={earliest} onChange={(event) => setEarliest(event.target.value)} />
      </label>
      <label>
        Latest
        <input type="time" value={latest} onChange={(event) => setLatest(event.target.value)} />
      </label>
      <button
        type="button"
        className="secondary small"
        onClick={() => onRevise(booking, timeToMinutes(earliest), timeToMinutes(latest))}
      >
        Revise time
      </button>
      {suggestion && (
        <button type="button" className="primary small" onClick={onMove}>
          Move to {suggestion.toSlot.code}
        </button>
      )}
      <button type="button" className="textButton" onClick={onRelease}>
        Release slot
      </button>
    </div>
  );
}

