"use client"

import { useEffect, useRef } from "react"

interface CrewLocation {
  user_id: string; lat: number; lng: number; updated_at: string; email?: string
}

interface Props {
  locations: CrewLocation[]
}

export default function MapView({ locations }: Props) {
  const mapRef = useRef<any>(null)
  const mapInstanceRef = useRef<any>(null)
  const markersRef = useRef<any[]>([])

  useEffect(() => {
    if (!mapRef.current) return
    if (typeof window === "undefined") return

    async function initMap() {
      const L = (await import("leaflet")).default
      await import("leaflet/dist/leaflet.css" as any)

      // Fix default icon
      delete (L.Icon.Default.prototype as any)._getIconUrl
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      })

      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove()
      }

      const center: [number, number] = locations.length > 0
        ? [locations[0].lat, locations[0].lng]
        : [29.7604, -95.3698]

      const map = L.map(mapRef.current, { zoomControl: true }).setView(center, 13)

      // Auto-center on browser location if no crew
      if (locations.length === 0 && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(pos => {
          map.setView([pos.coords.latitude, pos.coords.longitude], 13)
        })
      }
      mapInstanceRef.current = map

      L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
        attribution: "&copy; CARTO",
        subdomains: "abcd",
        maxZoom: 19,
      }).addTo(map)

      markersRef.current = locations.map(loc => {
        const minsAgo = Math.floor((Date.now() - new Date(loc.updated_at).getTime()) / 60000)
        const secsAgo = Math.floor((Date.now() - new Date(loc.updated_at).getTime()) / 1000)
        const name = loc.email?.split("@")[0] ?? "Crew"
        const isLive = secsAgo < 60

        const icon = L.divIcon({
          html: `<div style="background:#50c8a0;width:36px;height:36px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.4)">
            <span style="transform:rotate(45deg);display:block;text-align:center;line-height:30px;font-size:11px;font-weight:900;color:#fff">LS</span>
          </div>`,
          className: "",
          iconSize: [36, 36],
          iconAnchor: [18, 36],
          popupAnchor: [0, -40],
        })

        const marker = L.marker([loc.lat, loc.lng], { icon }).addTo(map)
        marker.bindPopup(`
          <div style="font-family:system-ui;font-size:13px;min-width:150px;padding:4px">
            <div style="font-weight:700;font-size:14px;margin-bottom:4px">${name}</div>
            ${loc.email ? `<div style="color:#666;font-size:11px;margin-bottom:6px">${loc.email}</div>` : ""}
            <div style="color:${isLive ? "#50c8a0" : "#888"};font-weight:600;font-size:12px">
              ${secsAgo < 10 ? " Live now" : secsAgo < 60 ? ` ${secsAgo}s ago` : `${minsAgo}m ago`}
            </div>
          </div>
        `)
        return marker
      })

      if (locations.length > 1) {
        const bounds = L.latLngBounds(locations.map(l => [l.lat, l.lng] as [number, number]))
        map.fitBounds(bounds, { padding: [40, 40] })
      }
    }

    initMap().catch(console.error)

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove()
        mapInstanceRef.current = null
      }
    }
  }, [locations])

  return <div ref={mapRef} style={{ height: "100%", width: "100%", borderRadius: 16 }} />
}
