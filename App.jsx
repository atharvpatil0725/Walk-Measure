import { useState, useEffect, useRef, useCallback } from "react";

// ---------- geo math ----------
const R = 6371000; // meters

function haversine(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const la1 = toRad(a.lat);
  const la2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// project lat/lng to local flat meters relative to a reference point
function toLocalMeters(ref, p) {
  const toRad = (d) => (d * Math.PI) / 180;
  const x = (toRad(p.lng - ref.lng) * R * Math.cos(toRad(ref.lat)));
  const y = toRad(p.lat - ref.lat) * R;
  return { x, y };
}

function polygonAreaM2(points) {
  if (points.length < 3) return 0;
  const ref = points[0];
  const pts = points.map((p) => toLocalMeters(ref, p));
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

const DIST_UNITS = {
  m: { label: "meters", short: "m", fromM: (v) => v },
  km: { label: "kilometers", short: "km", fromM: (v) => v / 1000 },
  ft: { label: "feet", short: "ft", fromM: (v) => v * 3.28084 },
  mi: { label: "miles", short: "mi", fromM: (v) => v / 1609.34 },
};

const AREA_UNITS = {
  sqm: { label: "sq. meters", short: "m²", fromM2: (v) => v },
  ha: { label: "hectares", short: "ha", fromM2: (v) => v / 10000 },
  acre: { label: "acres", short: "ac", fromM2: (v) => v / 4046.86 },
  sqft: { label: "sq. feet", short: "ft²", fromM2: (v) => v * 10.7639 },
  bigha: { label: "bigha (approx.)", short: "bigha", fromM2: (v) => v / 2529 },
};

function fmt(n) {
  if (n === 0) return "0";
  if (n < 10) return n.toFixed(2);
  if (n < 1000) return n.toFixed(1);
  return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

// ---------- contour background ----------
function ContourField() {
  const paths = [
    "M-20,60 C120,10 260,110 420,50 S680,10 820,70",
    "M-20,120 C140,70 260,170 420,110 S680,70 820,130",
    "M-20,180 C140,130 260,230 420,170 S680,130 820,190",
    "M-20,240 C140,190 260,290 420,230 S680,190 820,250",
    "M-20,300 C140,250 260,350 420,290 S680,250 820,310",
    "M-20,360 C140,310 260,410 420,350 S680,310 820,370",
  ];
  return (
    <svg
      className="absolute inset-0 w-full h-full opacity-[0.08] pointer-events-none"
      viewBox="0 0 800 400"
      preserveAspectRatio="xMidYMid slice"
    >
      {paths.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#E8E2D0" strokeWidth="1.5" />
      ))}
    </svg>
  );
}

// ---------- plot canvas (schematic, offline — no map tiles) ----------
function PlotView({ points, liveArea }) {
  const pad = 24;
  const size = 300;

  if (points.length === 0) {
    return (
      <div className="relative w-full aspect-square rounded-2xl border border-[#4A5A3D] bg-[#16210F] flex items-center justify-center overflow-hidden">
        <ContourField />
        <p className="relative font-mono text-xs tracking-widest text-[#7C8A6E] uppercase text-center px-8">
          Start walking your field boundary — points will plot here
        </p>
      </div>
    );
  }

  const ref = points[0];
  const local = points.map((p) => toLocalMeters(ref, p));
  const xs = local.map((p) => p.x);
  const ys = local.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);
  const scale = (size - pad * 2) / Math.max(spanX, spanY);

  const toSvg = (p) => {
    const x = pad + (p.x - minX) * scale + (size - pad * 2 - spanX * scale) / 2;
    const y = size - (pad + (p.y - minY) * scale + (size - pad * 2 - spanY * scale) / 2);
    return { x, y };
  };

  const svgPts = local.map(toSvg);
  const polyStr = svgPts.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <div className="relative w-full aspect-square rounded-2xl border border-[#4A5A3D] bg-[#16210F] overflow-hidden">
      <ContourField />
      <svg className="relative w-full h-full" viewBox={`0 0 ${size} ${size}`}>
        {svgPts.length >= 3 && (
          <polygon points={polyStr} fill="#E8A33D" fillOpacity="0.18" stroke="#E8A33D" strokeWidth="1.5" />
        )}
        {svgPts.length >= 2 && svgPts.length < 3 && (
          <polyline points={polyStr} fill="none" stroke="#E8A33D" strokeWidth="1.5" strokeDasharray="4 3" />
        )}
        {svgPts.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={i === svgPts.length - 1 ? 4.5 : 2.5}
            fill={i === svgPts.length - 1 ? "#E8A33D" : "#F1EDE0"}
            stroke="#16210F"
            strokeWidth="1"
          />
        ))}
      </svg>
      {/* compass rose */}
      <div className="absolute top-3 right-3 w-7 h-7 rounded-full border border-[#6B7A5E] flex items-center justify-center">
        <span className="font-mono text-[9px] text-[#9CAE8B]">N↑</span>
      </div>
      <div className="absolute bottom-3 left-3 font-mono text-[10px] text-[#7C8A6E]">
        {points.length} PT{points.length !== 1 ? "S" : ""}
      </div>
    </div>
  );
}

function download(filename, text) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function toGeoJSON(points, name) {
  const coords = points.map((p) => [p.lng, p.lat]);
  const isPolygon = points.length >= 3;
  if (isPolygon) coords.push(coords[0]);
  return JSON.stringify(
    {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { name },
          geometry: {
            type: isPolygon ? "Polygon" : "LineString",
            coordinates: isPolygon ? [coords] : coords,
          },
        },
      ],
    },
    null,
    2
  );
}

function Tool() {
  const [mode, setMode] = useState("area"); // "area" | "distance"
  const [tracking, setTracking] = useState(false);
  const [points, setPoints] = useState([]);
  const [distUnit, setDistUnit] = useState("m");
  const [areaUnit, setAreaUnit] = useState("acre");
  const [gpsStatus, setGpsStatus] = useState("idle"); // idle | locating | active | error | demo
  const [accuracy, setAccuracy] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [savedFields, setSavedFields] = useState([]);
  const [fieldName, setFieldName] = useState("");
  const [showSaved, setShowSaved] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  const watchId = useRef(null);
  const demoTimer = useRef(null);
  const lastAccepted = useRef(null);

  useEffect(() => {
    try {
      const loaded = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("field:")) {
          try {
            loaded.push(JSON.parse(localStorage.getItem(k)));
          } catch (e) {}
        }
      }
      loaded.sort((a, b) => b.savedAt - a.savedAt);
      setSavedFields(loaded);
    } catch (e) {}
  }, []);

  const totalDistance = points.reduce((sum, p, i) => {
    if (i === 0) return 0;
    return sum + haversine(points[i - 1], p);
  }, 0);
  const area = polygonAreaM2(points);

  const addPoint = useCallback((p) => {
    setPoints((prev) => [...prev, p]);
  }, []);

  const startGPS = () => {
    setErrorMsg("");
    if (!("geolocation" in navigator)) {
      setGpsStatus("error");
      setErrorMsg("GPS is not available in this browser.");
      return;
    }
    setGpsStatus("locating");
    setTracking(true);
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsStatus("active");
        setAccuracy(pos.coords.accuracy);
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const last = lastAccepted.current;
        // filter out noisy jitter: require >1.5m movement from last accepted point
        if (!last || haversine(last, p) > 1.5) {
          lastAccepted.current = p;
          addPoint(p);
        }
      },
      (err) => {
        setGpsStatus("error");
        setErrorMsg(
          err.code === 1
            ? "Location permission denied. Enable it to track your walk."
            : "Couldn't get a GPS signal. Try moving to open ground."
        );
        setTracking(false);
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
    );
  };

  const stopGPS = () => {
    if (watchId.current !== null) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    if (demoTimer.current) {
      clearInterval(demoTimer.current);
      demoTimer.current = null;
    }
    setTracking(false);
    setGpsStatus(points.length ? "idle" : "idle");
  };

  const runDemo = () => {
    setErrorMsg("");
    setPoints([]);
    lastAccepted.current = null;
    setGpsStatus("demo");
    setTracking(true);
    const base = { lat: 21.1458, lng: 79.0882 }; // Nagpur-area reference
    const shape = [
      { dx: 0, dy: 0 },
      { dx: 0.00035, dy: 0.00005 },
      { dx: 0.0006, dy: 0.00028 },
      { dx: 0.00055, dy: 0.00062 },
      { dx: 0.0002, dy: 0.00075 },
      { dx: -0.00015, dy: 0.0005 },
      { dx: -0.00005, dy: 0.00015 },
    ];
    let i = 0;
    demoTimer.current = setInterval(() => {
      if (i >= shape.length) {
        clearInterval(demoTimer.current);
        demoTimer.current = null;
        setTracking(false);
        setGpsStatus("idle");
        return;
      }
      const s = shape[i];
      addPoint({ lat: base.lat + s.dy, lng: base.lng + s.dx });
      i++;
    }, 550);
  };

  const reset = () => {
    stopGPS();
    setPoints([]);
    lastAccepted.current = null;
    setGpsStatus("idle");
    setErrorMsg("");
    setFieldName("");
    setSaveMsg("");
  };

  const saveField = async () => {
    if (points.length < 2) return;
    const name = fieldName.trim() || `Field ${new Date().toLocaleDateString()}`;
    const record = {
      id: `f_${Date.now()}`,
      name,
      points,
      area,
      distance: totalDistance,
      savedAt: Date.now(),
    };
    try {
      localStorage.setItem(`field:${record.id}`, JSON.stringify(record));
      setSavedFields((prev) => [record, ...prev]);
      setSaveMsg(`Saved "${name}"`);
      setTimeout(() => setSaveMsg(""), 2500);
    } catch (e) {
      setSaveMsg("Couldn't save — storage unavailable");
    }
  };

  const deleteField = async (id) => {
    try {
      localStorage.removeItem(`field:${id}`);
    } catch (e) {}
    setSavedFields((prev) => prev.filter((f) => f.id !== id));
  };

  const loadField = (f) => {
    setPoints(f.points);
    setFieldName(f.name);
    setShowSaved(false);
    setGpsStatus("idle");
    setTracking(false);
  };

  const exportField = () => {
    if (points.length < 2) return;
    const name = fieldName.trim() || "field";
    download(`${name.replace(/\s+/g, "_")}.geojson`, toGeoJSON(points, name));
  };

  useEffect(() => {
    return () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
      if (demoTimer.current) clearInterval(demoTimer.current);
    };
  }, []);

  const distDisplay = DIST_UNITS[distUnit].fromM(totalDistance);
  const areaDisplay = AREA_UNITS[areaUnit].fromM2(area);

  const statusText = {
    idle: "Ready",
    locating: "Finding GPS signal…",
    active: "Tracking",
    demo: "Demo walk",
    error: "Signal error",
  }[gpsStatus];

  const statusColor = {
    idle: "#7C8A6E",
    locating: "#E8A33D",
    active: "#E8A33D",
    demo: "#E8A33D",
    error: "#A6572D",
  }[gpsStatus];

  return (
    <div
      className="w-full flex flex-col items-center"
      style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      <div className="w-full max-w-md px-5 pt-2 pb-10 flex flex-col gap-5">
        {/* header */}
        <div className="flex items-baseline justify-between">
          <div>
            <p
              className="text-[11px] tracking-[0.2em] uppercase font-medium"
              style={{ color: "#7C8A6E", fontFamily: "'JetBrains Mono', monospace" }}
            >
              Field Survey
            </p>
            <h1
              className="text-2xl font-semibold -mt-0.5"
              style={{ color: "#F1EDE0", fontFamily: "'Space Grotesk', sans-serif" }}
            >
              Walk & Measure
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowSaved(true)}
              className="text-[11px] uppercase tracking-wider px-2 py-1 rounded-md"
              style={{ color: "#9CAE8B", background: "#22301A", fontFamily: "'JetBrains Mono', monospace" }}
            >
              Fields ({savedFields.length})
            </button>
            <div className="flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full"
                style={{ background: statusColor, boxShadow: tracking ? `0 0 8px ${statusColor}` : "none" }}
              />
              <span
                className="text-[11px] uppercase tracking-wider"
                style={{ color: statusColor, fontFamily: "'JetBrains Mono', monospace" }}
              >
                {statusText}
              </span>
            </div>
          </div>
        </div>

        {showSaved && (
          <div
            className="rounded-2xl p-4 flex flex-col gap-2"
            style={{ background: "#16210F", border: "1px solid #33422A" }}
          >
            <div className="flex items-center justify-between">
              <p
                className="text-sm font-semibold"
                style={{ color: "#F1EDE0", fontFamily: "'Space Grotesk', sans-serif" }}
              >
                Saved fields
              </p>
              <button
                onClick={() => setShowSaved(false)}
                className="text-xs"
                style={{ color: "#7C8A6E", fontFamily: "'JetBrains Mono', monospace" }}
              >
                close
              </button>
            </div>
            {savedFields.length === 0 && (
              <p className="text-xs" style={{ color: "#5E6E51", fontFamily: "'JetBrains Mono', monospace" }}>
                Nothing saved yet — walk a field and tap "Save field".
              </p>
            )}
            {savedFields.map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between gap-2 rounded-lg px-3 py-2"
                style={{ background: "#1F2C15" }}
              >
                <button onClick={() => loadField(f)} className="text-left flex-1">
                  <p className="text-sm" style={{ color: "#F1EDE0" }}>
                    {f.name}
                  </p>
                  <p
                    className="text-[11px]"
                    style={{ color: "#7C8A6E", fontFamily: "'JetBrains Mono', monospace" }}
                  >
                    {fmt(AREA_UNITS.acre.fromM2(f.area))} ac · {new Date(f.savedAt).toLocaleDateString()}
                  </p>
                </button>
                <button
                  onClick={() => deleteField(f.id)}
                  className="text-xs px-2 py-1 rounded-md"
                  style={{ color: "#E8B79A", background: "#2A1A12", fontFamily: "'JetBrains Mono', monospace" }}
                >
                  delete
                </button>
              </div>
            ))}
          </div>
        )}

        {/* mode toggle */}
        <div
          className="flex rounded-xl p-1 gap-1"
          style={{ background: "#16210F", border: "1px solid #33422A" }}
        >
          {["area", "distance"].map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className="flex-1 py-2 rounded-lg text-sm font-medium capitalize transition-colors"
              style={{
                background: mode === m ? "#3C4E30" : "transparent",
                color: mode === m ? "#F1EDE0" : "#7C8A6E",
                fontFamily: "'Space Grotesk', sans-serif",
              }}
            >
              {m === "area" ? "Field area" : "Path distance"}
            </button>
          ))}
        </div>

        {/* readout */}
        <div
          className="rounded-2xl p-5 flex flex-col gap-1"
          style={{ background: "#16210F", border: "1px solid #33422A" }}
        >
          <p
            className="text-[11px] uppercase tracking-widest"
            style={{ color: "#7C8A6E", fontFamily: "'JetBrains Mono', monospace" }}
          >
            {mode === "area" ? "Area covered" : "Distance walked"}
          </p>
          <div className="flex items-end gap-2">
            <span
              className="text-5xl font-semibold tabular-nums"
              style={{ color: "#E8A33D", fontFamily: "'JetBrains Mono', monospace" }}
            >
              {mode === "area" ? fmt(areaDisplay) : fmt(distDisplay)}
            </span>
            <span
              className="text-lg mb-1"
              style={{ color: "#9CAE8B", fontFamily: "'JetBrains Mono', monospace" }}
            >
              {mode === "area" ? AREA_UNITS[areaUnit].short : DIST_UNITS[distUnit].short}
            </span>
          </div>

          {/* unit chips */}
          <div className="flex flex-wrap gap-1.5 mt-2">
            {Object.entries(mode === "area" ? AREA_UNITS : DIST_UNITS).map(([key, u]) => {
              const active = mode === "area" ? areaUnit === key : distUnit === key;
              return (
                <button
                  key={key}
                  onClick={() => (mode === "area" ? setAreaUnit(key) : setDistUnit(key))}
                  className="px-2.5 py-1 rounded-md text-xs"
                  style={{
                    background: active ? "#E8A33D" : "#22301A",
                    color: active ? "#16210F" : "#9CAE8B",
                    fontFamily: "'JetBrains Mono', monospace",
                  }}
                >
                  {u.short}
                </button>
              );
            })}
          </div>

          {accuracy !== null && gpsStatus === "active" && (
            <p className="text-[11px] mt-2" style={{ color: "#7C8A6E", fontFamily: "'JetBrains Mono', monospace" }}>
              GPS accuracy: ±{accuracy.toFixed(0)}m {accuracy > 15 && "· move to open sky for better signal"}
            </p>
          )}
        </div>

        {/* plot */}
        <PlotView points={points} liveArea={area} />

        {errorMsg && (
          <div
            className="rounded-lg px-3 py-2.5 text-sm"
            style={{ background: "#2A1A12", border: "1px solid #A6572D", color: "#E8B79A" }}
          >
            {errorMsg}
          </div>
        )}

        {/* field name + save/export */}
        {points.length >= 2 && !tracking && (
          <div
            className="rounded-2xl p-4 flex flex-col gap-2.5"
            style={{ background: "#16210F", border: "1px solid #33422A" }}
          >
            <input
              value={fieldName}
              onChange={(e) => setFieldName(e.target.value)}
              placeholder="Name this field (e.g. North plot)"
              className="w-full rounded-lg px-3 py-2.5 text-sm outline-none"
              style={{
                background: "#1F2C15",
                color: "#F1EDE0",
                border: "1px solid #33422A",
                fontFamily: "'Inter', sans-serif",
              }}
            />
            <div className="flex gap-2.5">
              <button
                onClick={saveField}
                className="flex-1 py-2.5 rounded-lg text-sm font-medium"
                style={{ background: "#3C4E30", color: "#F1EDE0", fontFamily: "'Space Grotesk', sans-serif" }}
              >
                Save field
              </button>
              <button
                onClick={exportField}
                className="flex-1 py-2.5 rounded-lg text-sm font-medium border"
                style={{ borderColor: "#4A5A3D", color: "#9CAE8B", fontFamily: "'Space Grotesk', sans-serif" }}
              >
                Export GeoJSON
              </button>
            </div>
            {saveMsg && (
              <p className="text-xs text-center" style={{ color: "#E8A33D", fontFamily: "'JetBrains Mono', monospace" }}>
                {saveMsg}
              </p>
            )}
          </div>
        )}

        {/* controls */}
        <div className="flex flex-col gap-2.5">
          {!tracking ? (
            <button
              onClick={startGPS}
              className="w-full py-4 rounded-xl text-base font-semibold tracking-wide"
              style={{ background: "#E8A33D", color: "#16210F", fontFamily: "'Space Grotesk', sans-serif" }}
            >
              Start walking boundary
            </button>
          ) : (
            <button
              onClick={stopGPS}
              className="w-full py-4 rounded-xl text-base font-semibold tracking-wide"
              style={{ background: "#A6572D", color: "#F1EDE0", fontFamily: "'Space Grotesk', sans-serif" }}
            >
              Stop tracking
            </button>
          )}

          <div className="flex gap-2.5">
            <button
              onClick={reset}
              disabled={tracking}
              className="flex-1 py-3 rounded-xl text-sm font-medium border disabled:opacity-40"
              style={{ borderColor: "#4A5A3D", color: "#9CAE8B", fontFamily: "'Space Grotesk', sans-serif" }}
            >
              Reset
            </button>
            <button
              onClick={runDemo}
              disabled={tracking}
              className="flex-1 py-3 rounded-xl text-sm font-medium border disabled:opacity-40"
              style={{ borderColor: "#4A5A3D", color: "#9CAE8B", fontFamily: "'Space Grotesk', sans-serif" }}
            >
              Try demo walk
            </button>
          </div>
        </div>

        <p
          className="text-[11px] text-center leading-relaxed px-2"
          style={{ color: "#5E6E51", fontFamily: "'JetBrains Mono', monospace" }}
        >
          All calculations run on-device — no map tiles or servers needed once the page has loaded.
        </p>
      </div>
    </div>
  );
}

// ---------------- Landing page ----------------

const FEATURES = [
  {
    n: "01",
    title: "Walk the boundary",
    body: "Turn on GPS, walk the edge of your field, and the app plots every point automatically. No survey equipment needed.",
  },
  {
    n: "02",
    title: "Live area & distance",
    body: "See area and perimeter update in real time as you walk — shown big, on-screen, readable in direct sunlight.",
  },
  {
    n: "03",
    title: "Any unit you use",
    body: "Acres, hectares, bigha, square meters, square feet, kilometers, miles — switch with one tap, no conversion math.",
  },
  {
    n: "04",
    title: "Works with no signal",
    body: "All math runs on your device. Once the app is loaded, it needs no internet — built for fields, not offices.",
  },
  {
    n: "05",
    title: "Save every field",
    body: "Name and store as many fields as you track. Come back later, load any of them, compare season to season.",
  },
  {
    n: "06",
    title: "Export for real tools",
    body: "Pull any field out as GeoJSON — opens straight in Google Earth, QGIS, or the mapping software your buyer or bank wants.",
  },
];

const STEPS = [
  { n: "1", label: "Stand at a corner of your field", detail: "Open the tool and tap Start walking boundary." },
  { n: "2", label: "Walk the full edge", detail: "Keep a steady pace. The app drops a point every time you move." },
  { n: "3", label: "Return to your start point", detail: "Tap Stop tracking once you've walked the full perimeter." },
  { n: "4", label: "Read the number", detail: "Area and distance are already calculated — pick your unit and you're done." },
];

function Landing({ onTryNow }) {
  return (
    <div className="w-full flex flex-col items-center">
      {/* nav */}
      <nav className="w-full max-w-5xl px-5 md:px-8 py-5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className="w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold"
            style={{ background: "#E8A33D", color: "#16210F", fontFamily: "'Space Grotesk', sans-serif" }}
          >
            W
          </div>
          <span
            className="text-sm font-semibold tracking-wide"
            style={{ color: "#F1EDE0", fontFamily: "'Space Grotesk', sans-serif" }}
          >
            Walk &amp; Measure
          </span>
        </div>
        <button
          onClick={onTryNow}
          className="text-xs px-3.5 py-2 rounded-lg font-medium"
          style={{ background: "#3C4E30", color: "#F1EDE0", fontFamily: "'Space Grotesk', sans-serif" }}
        >
          Open tool
        </button>
      </nav>

      {/* hero */}
      <header className="relative w-full max-w-5xl px-5 md:px-8 pt-10 pb-16 overflow-hidden rounded-3xl mx-3">
        <ContourField />
        <div className="relative flex flex-col items-start gap-5 max-w-2xl">
          <span
            className="text-[11px] uppercase tracking-[0.25em] px-2.5 py-1 rounded-full border"
            style={{ color: "#E8A33D", borderColor: "#4A5A3D", fontFamily: "'JetBrains Mono', monospace" }}
          >
            No survey chain. No signal needed.
          </span>
          <h1
            className="text-4xl md:text-5xl font-semibold leading-tight"
            style={{ color: "#F1EDE0", fontFamily: "'Space Grotesk', sans-serif" }}
          >
            Measure any field by walking its edge.
          </h1>
          <p
            className="text-base md:text-lg leading-relaxed"
            style={{ color: "#9CAE8B" }}
          >
            Walk the boundary of your land and get precise area and distance instantly — in acres, hectares, or
            bigha. Built for open ground with patchy signal, not office WiFi.
          </p>
          <div className="flex gap-3 pt-2">
            <button
              onClick={onTryNow}
              className="px-6 py-3.5 rounded-xl text-sm font-semibold"
              style={{ background: "#E8A33D", color: "#16210F", fontFamily: "'Space Grotesk', sans-serif" }}
            >
              Start measuring →
            </button>
          </div>
        </div>
      </header>

      {/* features */}
      <section className="w-full max-w-5xl px-5 md:px-8 py-14">
        <p
          className="text-[11px] uppercase tracking-[0.2em] mb-2"
          style={{ color: "#7C8A6E", fontFamily: "'JetBrains Mono', monospace" }}
        >
          Everything it does
        </p>
        <h2
          className="text-2xl md:text-3xl font-semibold mb-8"
          style={{ color: "#F1EDE0", fontFamily: "'Space Grotesk', sans-serif" }}
        >
          Built for the field, not the office
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map((f) => (
            <div
              key={f.n}
              className="rounded-2xl p-5 flex flex-col gap-2"
              style={{ background: "#16210F", border: "1px solid #33422A" }}
            >
              <span
                className="text-xs"
                style={{ color: "#5E6E51", fontFamily: "'JetBrains Mono', monospace" }}
              >
                {f.n}
              </span>
              <h3
                className="text-base font-semibold"
                style={{ color: "#F1EDE0", fontFamily: "'Space Grotesk', sans-serif" }}
              >
                {f.title}
              </h3>
              <p className="text-sm leading-relaxed" style={{ color: "#9CAE8B" }}>
                {f.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* how it works */}
      <section className="w-full max-w-5xl px-5 md:px-8 py-14">
        <p
          className="text-[11px] uppercase tracking-[0.2em] mb-2"
          style={{ color: "#7C8A6E", fontFamily: "'JetBrains Mono', monospace" }}
        >
          How it works
        </p>
        <h2
          className="text-2xl md:text-3xl font-semibold mb-8"
          style={{ color: "#F1EDE0", fontFamily: "'Space Grotesk', sans-serif" }}
        >
          Four steps, no training needed
        </h2>
        <div className="flex flex-col gap-0">
          {STEPS.map((s, i) => (
            <div key={s.n} className="flex gap-4 items-start py-4" style={{ borderTop: i > 0 ? "1px solid #2A3620" : "none" }}>
              <span
                className="text-2xl font-semibold w-10 shrink-0"
                style={{ color: "#E8A33D", fontFamily: "'JetBrains Mono', monospace" }}
              >
                {s.n}
              </span>
              <div>
                <p className="text-base font-medium" style={{ color: "#F1EDE0", fontFamily: "'Space Grotesk', sans-serif" }}>
                  {s.label}
                </p>
                <p className="text-sm mt-0.5" style={{ color: "#7C8A6E" }}>
                  {s.detail}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function App() {
  return (
    <div style={{ background: "#1B2A1F", minHeight: "100vh" }}>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap');
        * { box-sizing: border-box; }
        html { scroll-behavior: smooth; }
      `}</style>

      <Landing onTryNow={() => document.getElementById("tool").scrollIntoView({ behavior: "smooth" })} />

      <section id="tool" className="w-full flex flex-col items-center pt-10 pb-6">
        <div className="w-full max-w-md px-5">
          <p
            className="text-[11px] uppercase tracking-[0.2em] mb-1"
            style={{ color: "#7C8A6E", fontFamily: "'JetBrains Mono', monospace" }}
          >
            The tool
          </p>
          <h2
            className="text-2xl font-semibold mb-1"
            style={{ color: "#F1EDE0", fontFamily: "'Space Grotesk', sans-serif" }}
          >
            Walk &amp; Measure
          </h2>
        </div>
        <Tool />
      </section>

      <footer className="w-full max-w-5xl mx-auto px-5 md:px-8 py-8 flex items-center justify-between">
        <span className="text-xs" style={{ color: "#5E6E51", fontFamily: "'JetBrains Mono', monospace" }}>
          Walk &amp; Measure — on-device field survey
        </span>
        <span className="text-xs" style={{ color: "#5E6E51", fontFamily: "'JetBrains Mono', monospace" }}>
          No signal required
        </span>
      </footer>
    </div>
  );
}