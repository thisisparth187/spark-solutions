import { useCallback, useEffect, useRef, useState } from "react";
import { api, minutesToTime, timeToMinutes } from "./api.js";
import ParkingMap from "./components/ParkingMap.jsx";
import { heroCarImage } from "./assets/heroCar.js";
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

  function go(nextPage) {
    setError("");
    setPage(nextPage);
  }

  async function handleBook(form) {
    setError("");
    try {
      const result = await api.book(form);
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
        >
          {selected?.booking && allocated && selected.id === allocated.slotId && (
            <SlotActions
              booking={selected.booking}
              suggestion={suggestion}
              onConfirm={() => bookingAction(api.confirm, selected.booking)}
              onRelease={() => bookingAction(api.release, selected.booking)}
              onRevise={handleRevise}
              onMove={handleMove}
            />
          )}
          {selected?.booking && (!allocated || selected.id !== allocated.slotId) && (
            <p className="ownerNote">
              Booked by another driver. Only they can revise or release this slot.
            </p>
          )}
          {error && <div className="inlineError">{error}</div>}
        </ParkingMap>
        {toast && (
          <div className="bookingToast">
            <span className="toastCheck">✓</span> {toast}
          </div>
        )}
        <button type="button" className="backButton" onClick={() => go("booking")}>
          ← Booking
        </button>
      </main>
    );
  }

  return (
    <main>
      <header className={`siteHeader ${scrolled ? "island" : ""}`}>
        <button type="button" className="logo" onClick={() => go("landing")}>
          SPARK
        </button>
        <nav>
          <button type="button" onClick={() => go("landing")}>How it works</button>
          <button type="button" onClick={() => go("map")}>Live map</button>
          <button type="button" onClick={() => go("checkin")}>Check-in</button>
          <button type="button" onClick={() => go("admin")}>Admin</button>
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
          <button type="button" className="primary small" onClick={() => go("booking")}>
            Book a slot
          </button>
        </nav>
      </header>

      {error && <div className="pageError">{error}</div>}

      {page === "landing" && (
        <Landing state={state} go={go} />
      )}
      {page === "login" && (
        <Login
          onLogin={(nextSession) => {
            setSession(nextSession);
            localStorage.setItem("spark-session", JSON.stringify(nextSession));
            go("booking");
          }}
        />
      )}
      {page === "checkin" && <CheckinPanel onState={setState} />}
      {page === "admin" && (
        <AdminPanel state={state} onState={setState} go={go} />
      )}
      {page === "booking" && (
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
        />
      )}
    </main>
  );
}

function BookingConfirmation({ confirmation, onViewMap }) {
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
      <div className="confirmCard">
        <div className="confirmRings">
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
          {booking.vehicle} · Gate {booking.gate} · Departure{" "}
          {minutesToTime(booking.earliest)}–{minutesToTime(booking.latest)}
        </p>
        <ul className="confirmSteps">
          <li><span>✓</span> Request received at Gate {booking.gate}</li>
          <li><span>✓</span> Tightest safe slot allocated</li>
          <li><span>✓</span> {held ? "Hold timer started" : "Gate volunteer notified"}</li>
        </ul>
        {ticketImage && (
          <div className="ticketQr">
            <img src={ticketImage} alt="Your SPARK booking ticket QR code" />
            <p>
              <b>Your entry ticket.</b> Screenshot or save it. Show this QR
              at the gate; the volunteer scans it to check you in.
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
        <button type="button" className="primary wide" onClick={onViewMap}>
          View on map
        </button>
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

function Landing({ state, go }) {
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
        <div className="landingCard">
          <h3>Your entry ticket</h3>
          <div className="miniTicket">
            <span>SPARK TICKET</span>
            <b>Bay A11 · Ground</b>
            <p>Show the QR at the gate. One scan checks you in. A second scan shows already checked in.</p>
          </div>
          <button type="button" className="primary wide" onClick={() => go("booking")}>
            Book and get ticket
          </button>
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
        <b>SPARK</b>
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
            <div className="roleGrid">
              {[
                ["driver", "Driver"],
                ["gate-a", "Gate A volunteer"],
                ["gate-b", "Gate B volunteer"],
                ["manager", "Manager"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={role === value ? "role on" : "role"}
                  onClick={() => setRole(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <label>
              Full name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" required />
            </label>
            {role === "driver" && (
              <label>
                Vehicle number
                <input value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="MH12-AB-1234" />
              </label>
            )}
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

function CheckinPanel({ onState }) {
  const [gate, setGate] = useState("A");
  const [code, setCode] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [result, setResult] = useState(null);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setScanning(false);
  }

  useEffect(() => stopCamera, []);

  async function submitCheckin(action) {
    try {
      const data = await action();
      setResult(data);
      if (data.state) onState(data.state);
    } catch (err) {
      if (err.data?.outcome) {
        setResult(err.data);
        if (err.data.state) onState(err.data.state);
      } else {
        setResult({ outcome: "invalid", message: err.message, booking: null });
      }
    }
  }

  async function startCamera() {
    if (!("BarcodeDetector" in window)) {
      setResult({
        outcome: "invalid",
        message: "Camera scanning is not supported in this browser. Paste the ticket code or search by vehicle number.",
        booking: null,
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setScanning(true);
      requestAnimationFrame(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        const scan = async () => {
          if (!streamRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0) {
              const value = codes[0].rawValue;
              stopCamera();
              setCode(value);
              await submitCheckin(() => api.checkin(value, gate));
              return;
            }
          } catch {
            // keep scanning
          }
          requestAnimationFrame(scan);
        };
        scan();
      });
    } catch {
      setResult({
        outcome: "invalid",
        message: "Camera permission denied. Paste the ticket code or search by vehicle number.",
        booking: null,
      });
    }
  }

  const tone =
    result?.outcome === "valid"
      ? "valid"
      : result?.outcome === "already"
        ? "warning"
        : "invalid";

  return (
    <section className="checkinPage">
      <h1>Gate check-in</h1>
      <p className="muted">
        Scan the driver's booking ticket QR. Only a valid, unused ticket
        checks the driver in.
      </p>
      <div className="checkinGrid">
        <div className="checkinCard">
          <label>
            Your gate
            <select value={gate} onChange={(event) => setGate(event.target.value)}>
              <option value="A">Gate A</option>
              <option value="B">Gate B</option>
            </select>
          </label>
          {scanning ? (
            <>
              <video ref={videoRef} className="scanVideo" playsInline muted />
              <button type="button" className="secondary wide" onClick={stopCamera}>
                Stop camera
              </button>
            </>
          ) : (
            <button type="button" className="primary wide" onClick={startCamera}>
              Scan ticket QR with camera
            </button>
          )}
          <label>
            Or paste ticket code
            <textarea
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder='{"type":"spark-ticket","bookingId":"...","token":"..."}'
              rows={3}
            />
          </label>
          <button
            type="button"
            className="secondary wide"
            onClick={() => submitCheckin(() => api.checkin(code.trim(), gate))}
          >
            Verify ticket code
          </button>
          <div className="checkinDivider">Phone dead or QR not scanning?</div>
          <label>
            Manual check-in by vehicle number
            <input
              value={vehicle}
              onChange={(event) => setVehicle(event.target.value)}
              placeholder="MH12-AB-1234"
            />
          </label>
          <button
            type="button"
            className="secondary wide"
            onClick={() => submitCheckin(() => api.checkinManual(vehicle, gate))}
          >
            Check in by vehicle
          </button>
        </div>

        <div className={`checkinResult ${result ? tone : "idle"}`} aria-live="polite">
          {!result && <p>Scan result will appear here.</p>}
          {result && (
            <>
              <h2>
                {result.outcome === "valid"
                  ? "✓ Checked in"
                  : result.outcome === "already"
                    ? "⚠ Already checked in"
                    : "✕ Do not allow entry"}
              </h2>
              <p>{result.message}</p>
              {result.booking && (
                <dl>
                  <div><dt>Driver</dt><dd>{result.booking.driverName || "—"}</dd></div>
                  <div><dt>Vehicle</dt><dd>{result.booking.vehicle}</dd></div>
                  <div>
                    <dt>Lane / Bay</dt>
                    <dd>
                      {result.booking.slot
                        ? `${result.booking.slot.lane} · Bay ${result.booking.slot.code} · ${result.booking.slot.floorLabel}`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>Departure</dt>
                    <dd>
                      {minutesToTime(result.booking.earliest)}–
                      {minutesToTime(result.booking.latest)}
                    </dd>
                  </div>
                </dl>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function AdminPanel({ state, onState, go }) {
  const [floor, setFloor] = useState("G");
  const [selected, setSelected] = useState(null);
  const [moveMode, setMoveMode] = useState(false);
  const [message, setMessage] = useState("");
  const booking = selected?.booking || null;

  async function removeBooking() {
    if (!booking) return;
    if (!window.confirm(`Remove booking for ${booking.vehicle} at ${selected.code}?`)) return;
    const result = await api.adminRemove(booking.id);
    onState(result.state);
    setSelected(null);
    setMoveMode(false);
    setMessage(`Removed ${booking.vehicle} from ${selected.code}.`);
  }

  async function handleSelect(slot) {
    if (moveMode && booking) {
      if (slot.booking) {
        setMessage("That bay is occupied. Click an empty bay to move the car.");
        return;
      }
      try {
        const result = await api.move(booking.id, slot.id);
        onState(result.state);
        setFloor(slot.floor);
        setSelected(result.state.slots.find((candidate) => candidate.id === slot.id));
        setMoveMode(false);
        setMessage(`Moved ${booking.vehicle} to ${slot.floorLabel} ${slot.code}.`);
      } catch (err) {
        setMessage(err.message);
      }
      return;
    }
    setSelected(slot);
    setMessage("");
  }

  return (
    <section className="adminPage">
      <div className="adminHead">
        <div>
          <h1>Admin panel</h1>
          <p className="muted">
            Click any car to see its booking. Move it to an empty bay or
            remove the booking.
          </p>
        </div>
        <div className="adminStats">
          <span><b>{state.counts.available}</b> available</span>
          <span><b>{state.counts.booked}</b> booked</span>
          <span><b>{state.counts.held}</b> held</span>
          <span><b>{state.counts.total}</b> total</span>
        </div>
      </div>
      {moveMode && booking && (
        <div className="adminMoveBanner">
          Moving {booking.vehicle} from {selected.code}. Click any empty bay
          on the map to place the car there.
          <button type="button" onClick={() => setMoveMode(false)}>Cancel move</button>
        </div>
      )}
      {message && <div className="adminMessage">{message}</div>}
      <div className="adminLayout">
        <div className="adminMap">
          <ParkingMap
            state={state}
            floor={floor}
            setFloor={setFloor}
            selected={selected}
            setSelected={handleSelect}
            allocatedId={booking ? selected.id : null}
            popupLabel="ADMIN · BOOKING"
          >
            {booking && (
              <div className="adminPopupActions">
                <button type="button" className="adminMoveButton" onClick={() => setMoveMode(true)}>
                  Move car
                </button>
                <button type="button" className="adminRemoveButton" onClick={removeBooking}>
                  Remove booking
                </button>
              </div>
            )}
          </ParkingMap>
        </div>
        <aside className="adminDetails">
          {!selected && <p>Click a car on the map to see booking details.</p>}
          {selected && !booking && (
            <>
              <h2>Slot {selected.code}</h2>
              <p className="muted">{selected.floorLabel} · Zone {selected.zone} · {selected.position}</p>
              <p>This bay is available.</p>
            </>
          )}
          {selected && booking && (
            <>
              <p className="adminEyebrow">{booking.status === "held" ? "Held booking" : "Confirmed booking"}</p>
              <h2>Slot {selected.code} · {selected.position}</h2>
              <dl>
                <div><dt>Driver</dt><dd>{booking.driverName || "—"}</dd></div>
                <div><dt>Vehicle</dt><dd>{booking.vehicle}</dd></div>
                <div><dt>Phone</dt><dd>{booking.contact || "—"}</dd></div>
                <div><dt>Gate</dt><dd>Gate {booking.gate}</dd></div>
                <div><dt>Floor / Zone</dt><dd>{selected.floorLabel} · Zone {selected.zone}</dd></div>
                <div><dt>Arrival</dt><dd>{booking.arrival != null ? minutesToTime(booking.arrival) : "—"}</dd></div>
                <div><dt>Departure</dt><dd>{minutesToTime(booking.earliest)}–{minutesToTime(booking.latest)}</dd></div>
                <div><dt>Margin</dt><dd>{booking.margin != null ? `${booking.margin} min` : "—"}</dd></div>
                <div><dt>Checked in</dt><dd>{booking.checkedInAt ? "Yes" : "Not yet"}</dd></div>
              </dl>
              {booking.reason && <p className="adminReason">{booking.reason}</p>}
              <div className="adminActions">
                <button type="button" className="adminMoveButton" onClick={() => setMoveMode(true)}>
                  Move car to another slot
                </button>
                <button type="button" className="adminRemoveButton" onClick={removeBooking}>
                  Remove booking
                </button>
              </div>
            </>
          )}
          <button type="button" className="secondary wide" onClick={() => go("checkin")}>
            Open gate check-in
          </button>
        </aside>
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
              Parking ground
              <input value="Festival Parking Ground" readOnly />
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
            <label>
              Exit allowance
              <input value="15 minutes safety margin" readOnly />
            </label>
          </div>
        </div>

        <div className="bookingCardFoot">
          <span className="footNote">ⓘ Fill all fields that have asterisk.</span>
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

