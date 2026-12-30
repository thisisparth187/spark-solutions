import { useRef, useState } from "react";
import { minutesToTime } from "../api.js";
import Car, { shadeFor } from "./Car.jsx";

const FLOORS = [
  { id: "G", label: "Ground" },
  { id: "F1", label: "Floor 1" },
  { id: "F2", label: "Floor 2" },
];

function Bay({ slot, allocated, selected, onSelect }) {
  const status = allocated
    ? "alloc"
    : slot.status === "confirmed"
      ? "booked"
      : slot.status === "held"
        ? "held"
        : "";
  return (
    <button
      type="button"
      aria-label={`Slot ${slot.code}`}
      className={`bay ${status} ${selected ? "sel" : ""}`}
      onClick={() => onSelect(slot)}
    >
      {slot.status === "confirmed" && <Car fill={allocated ? "#171717" : shadeFor(slot.id)} />}
      {slot.status === "held" && <Car fill="#b5b5b5" />}
    </button>
  );
}

function Zone({ title, slots, allocatedId, selectedId, onSelect }) {
  const rows = [1, 2, 3, 4].map((row) => slots.filter((slot) => slot.row === row));
  return (
    <div>
      <div className="zoneLabel">{title}</div>
      <div className="slotGrid">
        {rows[0].map((slot) => (
          <Bay key={slot.id} slot={slot} allocated={slot.id === allocatedId} selected={slot.id === selectedId} onSelect={onSelect} />
        ))}
        {rows[1].map((slot) => (
          <Bay key={slot.id} slot={slot} allocated={slot.id === allocatedId} selected={slot.id === selectedId} onSelect={onSelect} />
        ))}
        <div className="wall">WALL</div>
        {rows[2].map((slot) => (
          <Bay key={slot.id} slot={slot} allocated={slot.id === allocatedId} selected={slot.id === selectedId} onSelect={onSelect} />
        ))}
        {rows[3].map((slot) => (
          <Bay key={slot.id} slot={slot} allocated={slot.id === allocatedId} selected={slot.id === selectedId} onSelect={onSelect} />
        ))}
      </div>
    </div>
  );
}

export default function ParkingMap({
  state,
  floor,
  setFloor,
  selected,
  setSelected,
  allocatedId,
  children,
}) {
  const mapRef = useRef(null);
  const pointers = useRef(new Map());
  const moved = useRef(0);
  const lastDist = useRef(0);
  const [view, setView] = useState({ scale: 0.52, tx: -110, ty: -80 });

  const floorSlots = state.slots.filter((slot) => slot.floor === floor);
  const freeCount = (floorId) =>
    state.slots.filter((slot) => slot.floor === floorId && slot.status === "available").length;

  function zoom(factor, cx, cy) {
    const rect = mapRef.current.getBoundingClientRect();
    const x = cx ?? rect.width / 2;
    const y = cy ?? rect.height / 2;
    setView((current) => {
      const scale = Math.min(2, Math.max(0.45, current.scale * factor));
      return {
        scale,
        tx: x - (x - current.tx) * (scale / current.scale),
        ty: y - (y - current.ty) * (scale / current.scale),
      };
    });
  }

  function onPointerDown(event) {
    if (event.target.closest(".mapUi")) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    moved.current = 0;
    mapRef.current.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event) {
    if (!pointers.current.has(event.pointerId)) return;
    const prev = pointers.current.get(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      const dx = event.clientX - prev.x;
      const dy = event.clientY - prev.y;
      moved.current += Math.abs(dx) + Math.abs(dy);
      setView((current) => ({ ...current, tx: current.tx + dx, ty: current.ty + dy }));
    } else if (pointers.current.size === 2) {
      const pts = [...pointers.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastDist.current) zoom(dist / lastDist.current);
      lastDist.current = dist;
      moved.current += 10;
    }
  }

  function endPointer(event) {
    pointers.current.delete(event.pointerId);
    lastDist.current = 0;
    setTimeout(() => {
      moved.current = 0;
    }, 60);
  }

  function selectSlot(slot) {
    if (moved.current > 6) return;
    setSelected(slot);
  }

  const booking = selected?.booking;
  const statusLabel =
    selected?.id === allocatedId
      ? "Allocated to you"
      : selected?.status === "confirmed"
        ? "Booked"
        : selected?.status === "held"
          ? "Temporarily held"
          : "Available";

  return (
    <div
      className="mapCanvas"
      ref={mapRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onWheel={(event) => {
        const rect = mapRef.current.getBoundingClientRect();
        zoom(event.deltaY < 0 ? 1.12 : 0.89, event.clientX - rect.left, event.clientY - rect.top);
      }}
    >
      <div
        className="mapWorld"
        style={{ transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.scale})` }}
      >
        <div className="mapRoad top">
          <span>GATE A · ENTRY →</span>
          <span>EXIT →</span>
        </div>
        <div className="mapBoard">
          <Zone
            title="ZONE A"
            slots={floorSlots.filter((slot) => slot.zone === "A")}
            allocatedId={allocatedId}
            selectedId={selected?.id}
            onSelect={selectSlot}
          />
          <div className="aisle">CENTRAL AISLE</div>
          <Zone
            title="ZONE B"
            slots={floorSlots.filter((slot) => slot.zone === "B")}
            allocatedId={allocatedId}
            selectedId={selected?.id}
            onSelect={selectSlot}
          />
          <div className="crossAisle">CENTRAL CROSS AISLE →</div>
          <Zone
            title="ZONE C"
            slots={floorSlots.filter((slot) => slot.zone === "C")}
            allocatedId={allocatedId}
            selectedId={selected?.id}
            onSelect={selectSlot}
          />
          <div className="aisle">CENTRAL AISLE</div>
          <Zone
            title="ZONE D"
            slots={floorSlots.filter((slot) => slot.zone === "D")}
            allocatedId={allocatedId}
            selectedId={selected?.id}
            onSelect={selectSlot}
          />
        </div>
        <div className="mapRoad bottom">
          <span>← EXIT</span>
          <span>← ENTRY · GATE B</span>
        </div>
      </div>

      <div className="mapUi searchBar">
        <b>SPARK Parking</b>
        <span>Festival Parking · drag to explore</span>
      </div>
      <div className="mapUi mapHint">Drag to pan · Scroll to zoom</div>
      <div className="mapUi floorPicker">
        {FLOORS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={floor === item.id ? "on" : ""}
            onClick={() => setFloor(item.id)}
          >
            {item.label}
            <small>{freeCount(item.id)} available</small>
          </button>
        ))}
      </div>
      <div className="mapUi mapControls">
        <button type="button" onClick={() => zoom(1.25)} aria-label="Zoom in">+</button>
        <button type="button" onClick={() => zoom(0.8)} aria-label="Zoom out">−</button>
        <button
          type="button"
          onClick={() => setView({ scale: 0.52, tx: -110, ty: -80 })}
          aria-label="Recenter"
        >
          ◎
        </button>
      </div>
      <div className="mapUi mapLegend">
        <span><i className="swatch" />Available</span>
        <span>Car shown = Booked</span>
        <span><i className="swatch allocSwatch" />Allocated to you</span>
      </div>

      {selected && (
        <div className="mapUi bottomSheet">
          <div>
            <b>
              Slot {selected.code}
              <span className="muted">
                {" "}· {selected.floorLabel} · Zone {selected.zone} ·{" "}
                {selected.position === "front" ? "Front bay" : "Rear bay (wall side)"}
              </span>
            </b>
            <div className="muted">
              {booking
                ? `${booking.vehicle} · Gate ${booking.gate} · Departure ${minutesToTime(booking.earliest)}–${minutesToTime(booking.latest)}${booking.margin !== null ? ` · Safety margin ${booking.margin} min` : ""}`
                : "This bay is available for allocation."}
            </div>
            {children}
          </div>
          <span className="badge">{statusLabel}</span>
        </div>
      )}
    </div>
  );
}
