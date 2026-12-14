import React from "react";
import { MapContainer, TileLayer, CircleMarker, Circle, Popup } from "react-leaflet";
import { MapPin } from "lucide-react";
import "leaflet/dist/leaflet.css";

const DEFAULT_HOSPITAL = {
  name: "City Central Medical Center",
  lat: 12.9716,
  lng: 77.5946,
};

function markerStyle(donor) {
  if (donor.consent_blocked || donor.outreach_status === "blocked") {
    return {
      color: "#fb7185",
      fillColor: "#f43f5e",
      fillOpacity: 0.85,
      label: "Consent Restricted",
    };
  }
  if (donor.verdict === "ELIGIBLE" || donor.outreach_status === "connected") {
    return {
      color: "#34d399",
      fillColor: "#10b981",
      fillOpacity: 0.9,
      label: donor.outreach_status === "connected" ? "SMS Sent / Eligible" : "Eligible",
    };
  }
  return {
    color: "#fbbf24",
    fillColor: "#f59e0b",
    fillOpacity: 0.8,
    label: donor.status_label || "Excluded",
  };
}

export default function DonorMap({
  hospital = DEFAULT_HOSPITAL,
  donors = [],
  radiusKm = 50,
}) {
  const center = [hospital?.lat || DEFAULT_HOSPITAL.lat, hospital?.lng || DEFAULT_HOSPITAL.lng];

  return (
    <div className="rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400">
            <MapPin className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">
              Regional Donor Proximity Map
            </h3>
            <p className="text-xs text-gray-400">
              Showing {hospital?.name || DEFAULT_HOSPITAL.name} and {donors.length} donor{donors.length === 1 ? "" : "s"} within {radiusKm} km
            </p>
          </div>
        </div>

        {/* Map Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400 ring-2 ring-sky-400/30" />
            Hospital
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-emerald-400/30" />
            Eligible / Contacted
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-rose-500/30" />
            Consent Restricted
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-amber-400/30" />
            Clinically Excluded
          </span>
        </div>
      </div>

      <div className="lifeline-dark-map h-80 w-full overflow-hidden rounded-xl border border-white/10 bg-gray-900">
        <MapContainer
          center={center}
          zoom={11}
          scrollWheelZoom={false}
          className="h-full w-full"
          style={{ background: "#090d16" }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {/* Search Radius Circle */}
          <Circle
            center={center}
            radius={(Number(radiusKm) || 50) * 1000}
            pathOptions={{
              color: "#38bdf8",
              weight: 1,
              opacity: 0.4,
              fillColor: "#0ea5e9",
              fillOpacity: 0.05,
            }}
          />

          {/* Hospital Hub Marker */}
          <CircleMarker
            center={center}
            radius={10}
            pathOptions={{
              color: "#e0f2fe",
              weight: 2.5,
              fillColor: "#0284c7",
              fillOpacity: 1,
            }}
          >
            <Popup>
              <div className="text-xs font-sans text-gray-900">
                <div className="font-semibold">{hospital?.name || DEFAULT_HOSPITAL.name}</div>
                <div className="text-gray-600">Primary Blood Coordination Center</div>
              </div>
            </Popup>
          </CircleMarker>

          {/* Donor Markers */}
          {donors
            .filter((d) => typeof d.lat === "number" && typeof d.lng === "number" && (d.lat !== 0 || d.lng !== 0))
            .map((donor) => {
              const st = markerStyle(donor);
              return (
                <CircleMarker
                  key={donor.donor_id}
                  center={[donor.lat, donor.lng]}
                  radius={7}
                  pathOptions={{
                    color: st.color,
                    weight: 2,
                    fillColor: st.fillColor,
                    fillOpacity: st.fillOpacity,
                  }}
                >
                  <Popup>
                    <div className="text-xs font-sans text-gray-900 space-y-0.5">
                      <div className="font-semibold">
                        {donor.donor_id} {donor.blood_type ? `(${donor.blood_type})` : ""}
                      </div>
                      <div>Status: {st.label}</div>
                      {donor.distance_km !== undefined && donor.distance_km !== null && (
                        <div className="text-gray-600">{donor.distance_km} km from hospital</div>
                      )}
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })}
        </MapContainer>
      </div>
    </div>
  );
}
