import { sparkLogo } from "../assets/sparkLogo.js";
import { useEffect, useRef, useState } from "react";
import { minutesToTime } from "../api.js";
import Car, { shadeFor } from "./Car.jsx";

const FLOORS = [
  { id: "G", label: "Ground" },
  { id: "F1", label: "Floor 1" },
  { id: "F2", label: "Floor 2" },
];

// Each floor has its own design: name, zone patterns and divider style.
const FLOOR_DESIGNS = {
  G: {
    name: "Festival Ground",
    divider: "WALL",
    patterns: { A: "vertical", B: "vertical", C: "angled", D: "angled", E: "horizontal", F: "horizontal" },
  },
  F1: {
    name: "Office Deck",
    divider: "PLANTER",
    patterns: { A: "angled", B: "angled", C: "vertical", D: "vertical", E: "angled", F: "angled" },
  },
  F2: {
    name: "Rooftop Deck",
    divider: "SOLAR CANOPY",
    patterns: { A: "horizontal", B: "horizontal", C: "horizontal", D: "horizontal", E: "vertical", F: "vertical" },
  },
};

function Bay({ slot, allocated, selected, onSelect, registerBay }) {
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
      ref={(element) => registerBay?.(slot.id, element)}
      aria-label={`Slot ${slot.code}`}
      className={`bay ${status} ${selected ? "sel" : ""}`}
      onClick={() => onSelect(slot)}
    >
      {slot.status === "confirmed" && <Car fill={allocated ? "#171717" : shadeFor(slot.id)} />}
      {slot.status === "held" && <Car fill="#b5b5b5" />}
      {slot.status === "available" && slot.floor === "F1" && slot.col === 1 && (
        <span className="specialChip">ACCESS</span>
      )}
      {slot.status === "available" && slot.floor === "F2" && slot.col === 8 && (
        <span className="specialChip ev">EV</span>
      )}
      {allocated && (
        <span className="bayLabel">
          {slot.code} · {slot.position.toUpperCase()}
        </span>
      )}
    </button>
  );
}

function Zone({ zone, pattern, divider, slots, allocatedIds, selectedId, onSelect, registerBay }) {
  const rows = [1, 2, 3, 4].map((row) => slots.filter((slot) => slot.row === row));
  return (
    <div className={`zone pattern-${pattern}`}>
      <div className="zoneLabel">
        ZONE {zone} <small>{pattern}</small>
      </div>
      <div className="slotGrid">
        {rows[0].map((slot) => (
          <Bay key={slot.id} slot={slot} allocated={allocatedIds.includes(slot.id)} selected={slot.id === selectedId} onSelect={onSelect} registerBay={registerBay} />
        ))}
        {rows[1].map((slot) => (
          <Bay key={slot.id} slot={slot} allocated={allocatedIds.includes(slot.id)} selected={slot.id === selectedId} onSelect={onSelect} registerBay={registerBay} />
        ))}
        <div className="wall">{divider}</div>
        {rows[2].map((slot) => (
          <Bay key={slot.id} slot={slot} allocated={allocatedIds.includes(slot.id)} selected={slot.id === selectedId} onSelect={onSelect} registerBay={registerBay} />
        ))}
        {rows[3].map((slot) => (
          <Bay key={slot.id} slot={slot} allocated={allocatedIds.includes(slot.id)} selected={slot.id === selectedId} onSelect={onSelect} registerBay={registerBay} />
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
  allocatedIds = [],
  popupLabel,
  children,
}) {
  const mapRef = useRef(null);
  const worldRef = useRef(null);
  const bayRefs = useRef(new Map());
  const pointers = useRef(new Map());
  const moved = useRef(0);
  const lastDist = useRef(0);
  const [view, setView] = useState({ scale: 0.5, tx: 0, ty: 70 });

  const [popupPos, setPopupPos] = useState(null);
  const [animateView, setAnimateView] = useState(false);
  const floorSlots = state.slots.filter((slot) => slot.floor === floor);
  const freeCount = (floorId) =>
    state.slots.filter((slot) => slot.floor === floorId && slot.status === "available").length;

  function fitView() {
    const rect = mapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scale = Math.min(rect.width / 2520, rect.height / 1540) * 1.04;
    setView({
      scale,
      tx: (rect.width - 2520 * scale) / 2,
      ty: Math.max(64, (rect.height - 1540 * scale) / 2),
    });
  }

  function centerOnMySlot() {
    const targetId = allocatedId || selected?.id;
    if (!targetId) {
      fitView();
      return;
    }
    const targetFloor = targetId.split("-")[0];
    if (targetFloor !== floor) {
      setFloor(targetFloor);
      setTimeout(() => centerOnMySlot(), 120);
      return;
    }
    const element = bayRefs.current.get(targetId);
    const world = worldRef.current;
    const rect = mapRef.current?.getBoundingClientRect();
    if (!element || !world || !rect) {
      fitView();
      return;
    }
    const bayRect = element.getBoundingClientRect();
    const worldRect = world.getBoundingClientRect();
    const centerX = (bayRect.left + bayRect.width / 2 - worldRect.left) / view.scale;
    const centerY = (bayRect.top + bayRect.height / 2 - worldRect.top) / view.scale;
    const scale = rect.width < 700 ? 0.62 : 0.95;
    setAnimateView(true);
    const popupOffset = rect.width < 700 ? 72 : 0;
    setView({
      scale,
      tx: rect.width / 2 - popupOffset - centerX * scale,
      ty: rect.height / 2 - centerY * scale,
    });
    setTimeout(() => setAnimateView(false), 500);
  }

  useEffect(() => {
    if (!allocatedId) return undefined;
    const timer = setTimeout(() => centerOnMySlot(), 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allocatedId]);

  useEffect(() => {
    fitView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function registerBay(id, element) {
    if (element) bayRefs.current.set(id, element);
    else bayRefs.current.delete(id);
  }

  useEffect(() => {
    if (!selected) {
      setPopupPos(null);
      return;
    }
    const element = bayRefs.current.get(selected.id);
    const world = worldRef.current;
    if (!element || !world) return;
    const bayRect = element.getBoundingClientRect();
    const worldRect = world.getBoundingClientRect();
    const x = (bayRect.left - worldRect.left) / view.scale;
    const y = (bayRect.top - worldRect.top) / view.scale;
    const w = bayRect.width / view.scale;
    setPopupPos({ x: x > 2050 ? x - 340 : x + w + 16, y: Math.max(76, y - 24) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, floor, state.slots.length]);

  function zoom(factor, cx, cy) {
    const rect = mapRef.current.getBoundingClientRect();
    const x = cx ?? rect.width / 2;
    const y = cy ?? rect.height / 2;
    setView((current) => {
      const scale = Math.min(2, Math.max(0.32, current.scale * factor));
      return {
        scale,
        tx: x - (x - current.tx) * (scale / current.scale),
        ty: y - (y - current.ty) * (scale / current.scale),
      };
    });
  }

  function onPointerDown(event) {
    if (event.target.closest(".mapUi") || event.target.closest(".slotPopup")) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    moved.current = 0;
    // Do not capture yet: capturing on pointerdown steals the click from
    // the bay button, so the slot card would never reopen.
  }

  function onPointerMove(event) {
    if (!pointers.current.has(event.pointerId)) return;
    const prev = pointers.current.get(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      const dx = event.clientX - prev.x;
      const dy = event.clientY - prev.y;
      moved.current += Math.abs(dx) + Math.abs(dy);
      if (moved.current > 6 && !mapRef.current.hasPointerCapture(event.pointerId)) {
        mapRef.current.setPointerCapture(event.pointerId);
      }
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
    allocatedIds.includes(selected?.id)
      ? "YOUR SLOT"
      : selected?.status === "confirmed"
        ? "BOOKED SLOT"
        : selected?.status === "held"
          ? "HELD SLOT"
          : "AVAILABLE SLOT";
  const duration = booking
    ? `${minutesToTime(booking.earliest)} – ${minutesToTime(booking.latest)}`
    : "Free to allocate";
  const zoneBlock = (zone) => (
    <Zone
      key={zone}
      zone={zone}
      pattern={FLOOR_DESIGNS[floor].patterns[zone]}
      divider={FLOOR_DESIGNS[floor].divider}
      slots={floorSlots.filter((slot) => slot.zone === zone)}
      allocatedIds={allocatedIds}
      selectedId={selected?.id}
      onSelect={selectSlot}
      registerBay={registerBay}
    />
  );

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
        className={`mapWorld floor-${floor} ${animateView ? "animateView" : ""}`}
        ref={worldRef}
        style={{ transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.scale})` }}
      >
        <div className="mapRoad top">
          <span>GATE A · ENTRY →</span>
          <span>EXIT →</span>
        </div>
        <div className="mapBoard">
          {zoneBlock("A")}
          <div className="aisle">AISLE</div>
          {zoneBlock("B")}
          <div className="aisle">AISLE</div>
          {zoneBlock("C")}
          <div className="crossAisle">CENTRAL CROSS AISLE →</div>
          {zoneBlock("D")}
          <div className="aisle">AISLE</div>
          {zoneBlock("E")}
          <div className="aisle">AISLE</div>
          {zoneBlock("F")}
        </div>
        <div className="mapRoad bottom">
          <span>← EXIT</span>
          <span>← ENTRY · GATE B</span>
        </div>
        {selected && popupPos && (
          <div
            key={selected.id}
            className="slotPopup"
            style={{ left: popupPos.x, top: popupPos.y }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="slotPopupHead">
              <span>{statusLabel}</span>
              <button type="button" aria-label="Close" onClick={() => setSelected(null)}>
                ×
              </button>
            </div>
            <div className="slotPopupTitle">
              Slot {selected.code} · {selected.position === "front" ? "Front" : "Rear"}
            </div>
            <div className="slotPopupMeta">
              {selected.floorLabel} · Zone {selected.zone}
              {booking ? ` · ${booking.vehicle} · Gate ${booking.gate}` : ""}
            </div>
            <div className="slotPopupDuration">
              <small>DURATION</small>
              <b>{duration}</b>
              {booking?.margin !== null && booking?.margin !== undefined && (
                <span className="marginChip">Margin {booking.margin} min</span>
              )}
            </div>
            {children}
          </div>
        )}
      </div>

      <div className="mapUi searchBar">
        <img src={sparkLogo} alt="Spark Parking" className="mapLogoImg" />
        <span>{FLOOR_DESIGNS[floor].name} · drag to explore</span>
      </div>
      <div className="mapUi mapHint">Drag to pan · Scroll to zoom · Click your car</div>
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
          onClick={centerOnMySlot}
          aria-label="Go to my slot"
          title="Go to my slot"
        >
          ◎
        </button>
      </div>
      <div className="mapUi mapLegend">
        <span><i className="swatch" />Available</span>
        <span>Car shown = Booked</span>
        <span><i className="swatch allocSwatch" />Allocated to you</span>
      </div>

    </div>
  );
}
