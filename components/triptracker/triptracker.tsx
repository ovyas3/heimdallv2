"use client";
import { Fragment, useState, useEffect, useCallback, useMemo, useRef } from "react";
import Image from "next/image";
import {
  Truck,
  MapPin,
  Clock,
  CheckCircle,
  Eye,
  EyeOff,
  Package,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Building2,
  Satellite,
  Smartphone,
  Maximize,
  Radio,
  MessageCircle,
  AlertTriangle,
  Navigation,
  // Add this for Fastag
  AppWindow,
  AlertOctagon,
  Layers,
  Printer,
} from "lucide-react";
import { HelpModal } from "./help-modal";
import {
  FileText,
  Image as ImageIcon,
  X,
  Receipt,
  Download,
  Plus as PlusIcon,
  Minus as MinusIcon,
} from "lucide-react";
import "./triptracker.css";
// import KeplerMap from "./map/Kepler-map"; // or "../map/KeplerMap" if you rename the file
// To this:
import dynamic from "next/dynamic";


import { toTitleCase, isJslOutboundShipment } from "@/utils/stringUtils";

// import type { ViewState } from "react-map-gl";
// import type { MapRef } from "react-map-gl";

import { Ruler, BadgeCheck, PauseCircle, GitBranch } from "lucide-react"; // NEW
// import type { MapState } from "react-map-gl"
const KeplerMap = dynamic(() => import("./map/Kepler-map"), {
  ssr: false, // This is the key: it disables server-side rendering
  loading: () => (
    <div
      style={{
        height: "100%",
        background: "#f0f0f0",
        display: "grid",
        placeContent: "center",
      }}
    >
      Loading Map...
    </div>
  ),
});

export function TripTrackingDashboard({ uniqueCode }: { uniqueCode?: string }) {
  const [selectedHaltId, setSelectedHaltId] = useState<string | null>(null);

  const handleHaltClick = (haltId: string) => {
    if (!haltId) return;
    setMapState((prev: any) => ({ ...prev, mode: "map", showHalts: true }));
    setShowHaltPointsOnMap(true);
    setShowStoppagesOnMap(true);
    setSelectedHaltId(haltId);
    if (typeof window !== "undefined" && window.innerWidth <= 640) {
      setIsMapFull(true);
    }
  };

  const renderEventComments = (comments: string, haltId?: string) => {
    if (!comments) return "";
    const regex = /(\b[hH]\d+\b)/g;
    const parts = comments.split(regex);
    return parts.map((part, i) => {
      if (regex.test(part)) {
        let resolvedHaltId = haltId;
        if (!resolvedHaltId) {
          const haltNum = parseInt(part.substring(1), 10);
          if (!isNaN(haltNum) && haltData && haltData[haltNum - 1]) {
            resolvedHaltId = haltData[haltNum - 1]._id;
          }
        }
        const isSelected = resolvedHaltId && selectedHaltId === resolvedHaltId;
        return (
          <strong
            key={i}
            style={{
              color: isSelected ? "red" : "black",
              fontWeight: "bold",
              cursor: resolvedHaltId ? "pointer" : "default",
              textDecoration: resolvedHaltId ? "underline" : "none"
            }}
            onClick={() => resolvedHaltId && handleHaltClick(resolvedHaltId)}
          >
            {part}
          </strong>
        );
      }
      return part;
    });
  };
  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({
    tripOverview: false,
    vehicleDriver: false,
    tripMetadata: true,
    locations: false,
    journeyProgress: false,
    routeInsights: false,
    liveTracking: false,
    timeline: false,
    alerts: false,
    performance: true,
    tracking: true,
    info: false,
  });
  const [showInfoCards, setShowInfoCards] = useState(false);
  const [isTimelineDocked, setIsTimelineDocked] = useState(false);

  interface MapPoint {
    coordinates: number[];
    name: string;
    isCurrent: boolean;
  }
  interface ShipmentStop {
    location: Location;
    sequence: number;
    arrived_at?: string;
    finished_at: string;
  }
  interface FormattedLocation {
    id?: string;
    kind?: "pickup" | "drop";
    name: string;
    reference?: string;
    area?: string;
    date: string;
    time: string;
    arrived_at?: string;
    finished_at?: string;
  }
  // Add this interface along with your other interfaces
  interface FormattedStop {
    id?: string;
    kind: "pickup" | "drop";
    name: string;
    reference?: string;
    area?: string;
    date: string;
    time: string;
    arrived_at?: string;
    finished_at?: string;
  }
  interface Location {
    id: string;
    name: string;
    address: string;
    reference?: string;
    area?: string;
    geo_point: {
      coordinates: number[];
    };
  }
  interface Invoice {
    total_gross_weight?: number; // Use optional '?' if the property might not exist
    total_nop?: number; // Use optional '?' if the property might not exist
    // Add other properties from your API response if needed
  }
  // NEW — which tab is active inside the combined card
  const [activeInfoTab, setActiveInfoTab] = useState<"vehicle" | "metadata">(
    "vehicle"
  );
  const [tollHistoryData, setTollHistoryData] = useState<any[]>([]);
  const [simHistoryData, setSimHistoryData] = useState<any[]>([]);
  const [haltData, setHaltData] = useState<any[]>([]);
  const [customTooltip, setCustomTooltip] = useState<{
    x: number;
    y: number;
    text: string;
    align?: "left" | "right";
  } | null>(null);
  // Add this with your other useState hooks
  const [isPdfLoading, setIsPdfLoading] = useState(false);
  // Add this line with your other useState hooks
  const [epodLinks, setEpodLinks] = useState<string[]>([]);
  const [etaDelta, setEtaDelta] = useState({
    isLate: false,
    days: 0,
    hours: 0,
    minutes: 0,
  });
  // CHANGED — add `info`; you can delete `vehicleDriver` and `tripMetadata` if no longer used
  const [apiData, setApiData] = useState<any>(null);
  const isSupplierView = apiData?.shipper?._id === "694b847f2a7c87efd3fe4f09" && !!apiData?.supplier?._id;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSatelliteViewLocal, setIsSatelliteViewLocal] = useState(true);

  // Initialize from localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("map-theme");
      if (saved === "osm-light") {
        setIsSatelliteViewLocal(false);
      } else {
        // Default to satellite if nothing saved or satellite saved
        setIsSatelliteViewLocal(true);
      }
    }
  }, []);

  const handleToggleTheme = useCallback(() => {
    setIsSatelliteViewLocal((prev) => {
      const next = !prev;
      localStorage.setItem("map-theme", next ? "satellite" : "osm-light");
      return next;
    });
  }, []);

  const [mapPoints, setMapPoints] = useState<MapPoint[]>([]);
  const [intermediates, setIntermediates] = useState<FormattedStop[]>([]);

  // No-op here, merged into below effect
  // useEffect(() => {
  //   if (isSupplierView) {
  //     setMapState((prev) => ({ ...prev, mode: "map" }));
  //   }
  // }, [isSupplierView]);

  const [isMapFull, setIsMapFull] = useState(false); // <-- NEW state
  const [mapMode, setMapMode] = useState<"location" | "map">("location");
  const [timelineData, setTimelineData] = useState<any[]>([]);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [showAllPOs, setShowAllPOs] = useState(false);
  const [showAllEwayBills, setShowAllEwayBills] = useState(false);

  const poArray = useMemo(() => {
    const rawPos = apiData?.purchase_order;
    if (!rawPos) return [];

    const normalized = Array.isArray(rawPos) ? rawPos : [String(rawPos)];

    return normalized
      .flatMap((item: any) => String(item).split(","))
      .map((s: string) => s.trim())
      .filter(Boolean);
  }, [apiData?.purchase_order]);

  const calculateEtaDelta = useCallback((etaDateString: any, actualDateString: any) => {
    if (!etaDateString || !actualDateString) return;

    const eta = new Date(etaDateString);
    const actual = new Date(actualDateString);
    const diffInMs = actual.getTime() - eta.getTime();
    const isLate = diffInMs > 0;
    const absDiff = Math.abs(diffInMs);

    const days = Math.floor(absDiff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((absDiff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((absDiff % (1000 * 60 * 60)) / (1000 * 60));

    setEtaDelta({ isLate, days, hours, minutes });
  }, []);
  // This single state object controls the entire map's behavior
  const [mapState, setMapState] = useState({
    mode: "map", // 'location' or 'map' - DEFAULT TO MAP
    showHalts: false,
    showDeviations: false,
  });
  // simple example data for map (replace with your real points)
  // const points = [                                       // <-- NEW sample (or wire your data)
  //   {coordinates: [72.8777, 19.0760], ts: Date.now()-86400000, source: "GPS"},
  //   {coordinates: [73.8567, 18.5204], ts: Date.now()-43200000, source: "SIM"},
  //   {coordinates: [86.2029, 22.8046], ts: Date.now()-100000,    source: "APP"},
  // ] as any

  const [activeTimelineTab, setActiveTimelineTab] = useState<
    "timeline" | "tollHistory" | "documents" | "simHistory"
  >("timeline");
  // const ePods = [
  //   { id: "epod1", name: "ePOD - Gate 3", url: "/epods/epod1.jpg", thumb: "/epods/epod1-thumb.jpg" },
  //   { id: "epod2", name: "ePOD - Delivery Note", url: "/epods/epod2.jpg", thumb: "/epods/epod2-thumb.jpg" },
  //   { id: "epod3", name: "ePOD - Driver Sign", url: "/epods/epod3.jpg", thumb: "/epods/epod3-thumb.jpg" },
  // ]
  // ADDED — confirm popover + map highlight flags
  const [confirm, setConfirm] = useState<{
    open: boolean;
    kind?: "deviation" | "stoppage";
  }>({ open: false });

  const [showDeviationsOnMap, setShowDeviationsOnMap] = useState(false);
  const [showStoppagesOnMap, setShowStoppagesOnMap] = useState(false);
  const [destinations, setDestinations] = useState<FormattedLocation[]>([]);
  const [deviationCount, setDeviationCount] = useState(0);
  const [totalDeviationDistance, setTotalDeviationDistance] = useState(0);

  const [pickGateInTime, setPickGateInTime] = useState<string | null>(null);
  const [pickGateOutTime, setPickGateOutTime] = useState<string | null>(null);
  const [hasGoEvent, setHasGoEvent] = useState(false);

  const [dropGateInTime, setDropGateInTime] = useState<string | null>(null);
  const [dropGateOutTime, setDropGateOutTime] = useState<string | null>(null);

  useEffect(() => {
    if (isSupplierView) {
      setMapState((prev: any) => ({ ...prev, mode: "map" }));
    }
  }, [isSupplierView]);

  const formatEta = (utcString: any) => {
    if (!utcString) return "N/A";

    const date = new Date(utcString);

    // Add the explicit type annotation here
    const options: Intl.DateTimeFormatOptions = {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    };

    const formatter = new Intl.DateTimeFormat("en-GB", options);
    return formatter.format(date).replace(",", "");
  };

  const formatTimestamp = (
    timestamp: string | undefined,
    type: "full" | "date" | "time" = "full"
  ): string => {
    if (!timestamp) {
      return "N/A";
    }

    const date = new Date(timestamp);
    const options: Intl.DateTimeFormatOptions = {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Kolkata", // Explicitly specify IST
    };

    const formattedDate = date.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
    });
    const formattedTime = date.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

    if (type === "date") return formattedDate;
    if (type === "time") return formattedTime;

    // Default to full format
    return `${formattedDate}, ${formattedTime}`;
  };

  // --- ETA history (eta-calculations -> shipment_updates.ETA, via raccoon) ---
  // Newest first; the last entry is INITIAL (original delivery_date).
  const etaHistory: { checked_at: string; updated_eta: string; status: string }[] = apiData?.eta_history || [];
  const initialEta = etaHistory.find((e) => e.status === "INITIAL")?.updated_eta || apiData?.delivery_date;
  const currentEta = etaHistory[0]?.updated_eta || initialEta;
  // "+9h 34m", "+1d 2h", "+45m"; "" when on time / early.
  const formatEtaShift = (eta?: string, base?: string) => {
    if (!eta || !base) return "";
    const mins = Math.round((new Date(eta).getTime() - new Date(base).getTime()) / 60000);
    if (mins <= 0) return "";
    const d = Math.floor(mins / 1440);
    const h = Math.floor((mins % 1440) / 60);
    const m = mins % 60;
    return ["+", d ? `${d}d` : "", h ? `${d ? " " : ""}${h}h` : "", !d && m ? `${h ? " " : ""}${m}m` : ""].join("");
  };
  const currentDelay = formatEtaShift(currentEta, initialEta);

  // --- Derived helpers (no duplicates) -------------------------

  // picks everything between origin and final

  // --- UI state (no duplicates) --------------------------------
  const [showAllStops, setShowAllStops] = useState(false); // for intermediates
  const [showAllDests, setShowAllDests] = useState(false);
  const [openTooltipId, setOpenTooltipId] = useState(null);
  // This useEffect manages a timeout to hide the PDF loader
  // HIGHLIGHT: Add this new state for halt points
  const [showHaltPointsOnMap, setShowHaltPointsOnMap] = useState(false);

  // This effect runs whenever the modal's open state changes
  // ADDED — open/close + confirm actions
  const openConfirm = (kind: "deviation" | "stoppage") =>
    setConfirm({ open: true, kind });
  const closeConfirm = () => setConfirm({ open: false });

  const confirmYes = () => {
    // Check the kind of confirmation to determine the action
    if (confirm.kind === "stoppage") {
      setMapState({ mode: "map", showHalts: true, showDeviations: false });
      setShowHaltPointsOnMap(true);
      setShowStoppagesOnMap(true);
    } else if (confirm.kind === "deviation") {
      setMapState({ mode: "map", showHalts: false, showDeviations: true });
      // Handle deviation confirmation
      setShowDeviationsOnMap(true);
      setShowHaltPointsOnMap(false);
      setShowStoppagesOnMap(false);
    }

    if (typeof window !== "undefined" && window.innerWidth <= 640) {
      setIsMapFull(true);
    }

    closeConfirm();
  };

  const handleExitFullScreen = () => {
    setIsMapFull(false);

    if (typeof window !== "undefined" && window.innerWidth <= 640) {
      setMapState({
        mode: "location",
        showHalts: false,
        showDeviations: false,
      });
    }
  };

  const [docModal, setDocModal] = useState<{
    open: boolean;
    doc?: { id: string; name: string; url: string };
  }>({ open: false });

  const toggleSection = (sectionKey: string) => {
    setCollapsedSections((prev: Record<string, boolean>) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }));
  };

  const [shipmentStatus, setShipmentStatus] = useState("");
  const [statusClass, setStatusClass] = useState("loading");
  const [disableRefresh, setDisableRefresh] = useState(false);
  const handleKpiClick = (kpiId: any) => {
    setOpenTooltipId(openTooltipId === kpiId ? null : kpiId);
  };
  const getShipmentStatus = useCallback((statusCode: string) => {
    let status = "";

    let statusClass = "";

    switch (statusCode) {
      case "PNDG":
        status = "Pending";
        statusClass = "pending";
        break;
      case "ALC":
        status = "Allocated";
        statusClass = "allocated";
        break;
      case "ACPT":
        status = "Accepted";
        statusClass = "accepted";
        break;
      case "ASN":
        status = "Assigned";
        statusClass = "assigned";
        break;
      case "ITNS":
        status = "In Transit";
        statusClass = "in-transit";
        break;
      case "SP":
        status = "Towards Pickup";
        statusClass = "in-transit";
        break;
      case "AP":
        status = "At Pickup";
        statusClass = "at-location";
        break;
      case "ALD":
        status = "At Delivery";
        statusClass = "at-location";
        break;
      case "ABTR":
        status = "About to Reach";
        statusClass = "in-transit";
        break;
      case "CPTD":
        status = "Delivered";
        statusClass = "Delivered";
        break;
      case "CNCL": // Assuming 'CNCL' for cancelled
        status = "Cancelled";
        statusClass = "cancelled";

        break;
      default:
        status = statusCode || "Unknown"; // Fallback to the code itself or 'Unknown'
        statusClass = "unknown";
        break;
    }
    return { status, disableRefresh, statusClass };
  }, [disableRefresh]);
  const handleRefresh = () => {
    setRefreshTrigger((prev) => prev + 1);
  };

  // This useEffect handles the main shipment data
  const [pathData, setPathData] = useState({ sim: [], app: [], gps: [] });
  const lastFetchId = useRef("");
  useEffect(() => {
    if (!uniqueCode) return;
    const currentFetchId = `${uniqueCode}-${refreshTrigger}`;
    if (lastFetchId.current === currentFetchId) return;
    lastFetchId.current = currentFetchId;

    const fetchShipmentData = async () => {
      try {
        setLoading(true);

        const shipmentResponse = await fetch(
          `https://prod-api.instavans.com/api/raccoon/shipment?unique_code=${encodeURIComponent(
            uniqueCode ?? ""
          )}`
        );
        if (!shipmentResponse.ok)
          throw new Error(
            `Shipment API error! Status: ${shipmentResponse.status}`
          );
        const shipmentData = await shipmentResponse.json();
        const pickups = shipmentData.shipment.pickups || [];
        const deliveries = shipmentData.shipment.deliveries || [];
        const isJslOutbound = isJslOutboundShipment(shipmentData.shipment?.shipper, deliveries);
        const firstPick = pickups[0];
        const pickGateIn = isJslOutbound
          ? (shipmentData.shipment.created_at || shipmentData.shipment.pick_arrived_at || firstPick?.arrived_at || null)
          : (shipmentData.shipment.pick_arrived_at || firstPick?.arrived_at || null);
        const pickGateOut = isJslOutbound
          ? null
          : (shipmentData.shipment.pick_finished_at || firstPick?.finished_at || null);

        const lastDrop = deliveries[deliveries.length - 1];
        const dropGateIn = lastDrop?.arrived_at || shipmentData.shipment.drop_arrived_at || null;
        const dropGateOut = lastDrop?.finished_at || shipmentData.shipment.drop_finished_at || null;

        setApiData({
          ...shipmentData.shipment,
          pick_arrived_at: pickGateIn,
          pick_finished_at: pickGateOut,
          drop_arrived_at: dropGateIn,
          drop_finished_at: dropGateOut,
          gps: shipmentData.gps,
        });

        setPickGateInTime(pickGateIn);
        setPickGateOutTime(pickGateOut);

        setDropGateInTime(dropGateIn);
        setDropGateOutTime(dropGateOut);
        // Extract deviation count and total distance
        const deviations = shipmentData.shipment.deviation?.deviations || [];
        const deviationCountFromApi = deviations.length;
        const totalDistanceOffRoute = deviations.reduce(
          (sum: number, deviation: any) => {
            return sum + (deviation.distance || 0);
          },
          0
        );
        setDeviationCount(deviationCountFromApi);
        setTotalDeviationDistance(totalDistanceOffRoute);
        const allPickups = shipmentData.shipment.pickups;
        setIntermediates(
          allPickups.slice(1).map((p: ShipmentStop) => ({
            ...p,
            name: p.location.name,
            reference: p.location.reference,
            area: p.location.area,
            arrived_at: p.arrived_at,
            finished_at: p.finished_at,
            date: formatTimestamp(p.finished_at),
            time: formatTimestamp(p.finished_at),
          }))
        );
        const allDeliveries = shipmentData.shipment.deliveries;

        setDestinations(
          allDeliveries.slice(0, -1).map((d: ShipmentStop) => ({
            ...d,
            name: d.location.name,
            reference: d.location.reference,
            area: d.location.area,
            arrived_at: d.arrived_at,
            finished_at: d.finished_at,
            date: formatTimestamp(d.finished_at),
            time: formatTimestamp(d.finished_at),
          }))
        );
        const actualDelTime = lastDrop?.arrived_at || shipmentData.shipment.drop_arrived_at || lastDrop?.finished_at || shipmentData.shipment.drop_finished_at;

        calculateEtaDelta(
          shipmentData.shipment.delivery_date,
          actualDelTime
        );

        if (shipmentData.shipment?.latest_status) {
          const { status, statusClass } = getShipmentStatus(
            shipmentData.shipment.latest_status
          );
          setShipmentStatus(status);
          setStatusClass(statusClass);
        }

        const newMapPoints: MapPoint[] = [
          {
            coordinates:
              shipmentData.shipment.pickups[0].location.geo_point.coordinates,
            name: shipmentData.shipment.pickups[0].location.name,
            isCurrent: false,
          },
          {
            coordinates:
              shipmentData.shipment.deliveries[0].location.geo_point
                .coordinates,
            name: shipmentData.shipment.deliveries[0].location.name,
            isCurrent: false,
          },
        ];
        if (shipmentData.shipment.trip_tracker?.last_location) {
          newMapPoints.push({
            coordinates: shipmentData.shipment.trip_tracker.last_location,
            name: shipmentData.shipment.trip_tracker.last_location_address,
            isCurrent: true,
          });
        }
        setMapPoints(newMapPoints);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchShipmentData();
  }, [refreshTrigger, uniqueCode, calculateEtaDelta, getShipmentStatus]);

  // Set custom document title before printing so the saved PDF filename matches "trip_tracker - SIN"
  useEffect(() => {
    const handleBeforePrint = () => {
      const sin = apiData?.others?.sap_shipment_no || apiData?.SIN || "N/A";
      (window as any)._originalDocumentTitle = document.title;
      document.title = `trip_tracker - ${sin}`;
    };

    const handleAfterPrint = () => {
      if ((window as any)._originalDocumentTitle) {
        document.title = (window as any)._originalDocumentTitle;
      }
    };

    window.addEventListener("beforeprint", handleBeforePrint);
    window.addEventListener("afterprint", handleAfterPrint);

    return () => {
      window.removeEventListener("beforeprint", handleBeforePrint);
      window.removeEventListener("afterprint", handleAfterPrint);
    };
  }, [apiData]);

  // This useEffect handles the toll history data
  useEffect(() => {
    if (!apiData) return;
    const fetchTollHistory = async () => {
      try {
        const tollResponse = await fetch(
          `https://prod-api.instavans.com/api/raccoon/toll_history?unique_code=${encodeURIComponent(
            uniqueCode ?? ""
          )}`
        );
        if (!tollResponse.ok)
          throw new Error(`Toll API error! Status: ${tollResponse.status}`);
        const tollData = await tollResponse.json();
        setTollHistoryData(tollData.data ? [...tollData.data].reverse() : []);
      } catch (err: any) {
        console.error("Failed to fetch toll data:", err);
      }
    };
    fetchTollHistory();
  }, [refreshTrigger, uniqueCode, Boolean(apiData)]);

  // This useEffect handles the trails data
  useEffect(() => {
    if (!apiData) return;
    const fetchTrails = async () => {
      try {
        const trailsResponse = await fetch(
          `https://prod-api.instavans.com/api/raccoon/trails?unique_code=${encodeURIComponent(
            uniqueCode ?? ""
          )}`
        );
        if (!trailsResponse.ok)
          throw new Error(`Trails API error! Status: ${trailsResponse.status}`);
        const trailsData = await trailsResponse.json();

        setTimelineData(trailsData.trails);

        const isJslOutbound = isJslOutboundShipment(apiData?.shipper, apiData?.deliveries);
        if (trailsData?.trails && Array.isArray(trailsData.trails)) {
          const goTrail = trailsData.trails.find((t: any) => t.synopsis === "GO" && !t.is_deleted);
          setHasGoEvent(Boolean(goTrail));
          if (isJslOutbound && goTrail && goTrail.created_at) {
            setPickGateOutTime(goTrail.created_at);
            setApiData((prev: any) => {
              if (!prev || prev.pick_finished_at === goTrail.created_at) return prev;
              return { ...prev, pick_finished_at: goTrail.created_at };
            });
          }
        } else {
          setHasGoEvent(false);
        }
      } catch (err: any) {
        console.error("Failed to fetch trails data:", err);
      }
    };
    fetchTrails();
  }, [refreshTrigger, uniqueCode, Boolean(apiData), String(apiData?.shipper?._id || apiData?.shipper || "")]);

  // This useEffect handles the ePOD data
  useEffect(() => {
    if (!apiData || isSupplierView) return;
    const fetchEpods = async () => {
      try {
        const epodsResponse = await fetch(
          `https://prod-api.instavans.com/api/raccoon/epods?unique_code=${encodeURIComponent(
            uniqueCode ?? ""
          )}`
        );
        if (!epodsResponse.ok)
          throw new Error(`ePODs API error! Status: ${epodsResponse.status}`);
        const epodsData = await epodsResponse.json();
        const urls =
          epodsData.epods?.deliveries?.flatMap(
            (delivery: any) => delivery.epods
          ) || [];
        setEpodLinks(urls);
      } catch (err: any) {
        console.error("Failed to fetch ePODs data:", err);
      }
    };
    fetchEpods();
  }, [refreshTrigger, uniqueCode, Boolean(apiData), isSupplierView]);

  // This useEffect handles the halt data
  useEffect(() => {
    if (!apiData) return;
    const fetchHaltData = async () => {
      try {
        const haltResponse = await fetch(
          `https://prod-api.instavans.com/api/raccoon/halt?unique_code=${encodeURIComponent(
            uniqueCode ?? ""
          )}`
        );
        if (!haltResponse.ok)
          throw new Error(`Halt API error! Status: ${haltResponse.status}`);
        const haltData = await haltResponse.json();
        setHaltData(haltData);
      } catch (err: any) {
        console.error("Failed to fetch halt data:", err);
      }
    };
    fetchHaltData();
  }, [refreshTrigger, uniqueCode, Boolean(apiData)]);

  // This useEffect handles the SIM History data
  useEffect(() => {
    if (!apiData || !apiData.trip_tracker?.methods?.includes("SIM")) return;
    const fetchSimHistory = async () => {
      try {
        const simHistoryResponse = await fetch(
          `https://prod-api.instavans.com/api/raccoon/sim-trail?unique_code=${encodeURIComponent(
            uniqueCode ?? ""
          )}`
        );
        if (!simHistoryResponse.ok) {
          // If 404 or other error, we might just have empty data, but let's log it
          console.log(`SIM History API status: ${simHistoryResponse.status}`);
        }

        if (simHistoryResponse.ok) {
          const simData = await simHistoryResponse.json();
          setSimHistoryData(simData.data ? [...simData.data].reverse() : []);
        }
      } catch (err: any) {
        console.error("Failed to fetch SIM history data:", err);
      }
    };
    fetchSimHistory();
  }, [refreshTrigger, uniqueCode, Boolean(apiData), apiData?.trip_tracker?.methods?.includes("SIM")]);

  // This useEffect manages a timeout to hide the PDF loader
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (docModal.open) {
      // Hide the loader after 5 seconds, even if onLoad doesn't fire
      timer = setTimeout(() => {
        setIsPdfLoading(false);
      }, 5000); // 5 seconds
    }

    // Cleanup function to clear the timer if the modal is closed early
    return () => {
      clearTimeout(timer);
    };
  }, [docModal.open]); // This effect runs whenever the modal's open state changes

  // Corrected code for TripTrackingDashboard.tsx
  const handleToggleMapView = () => {
    // setMapMode(prevMode => {

    //   if (prevMode === 'map') {
    //     setShowHaltPointsOnMap(false);
    //     return 'location';
    //   } else {
    //     return 'map';
    //   }
    // });
    setMapState((prev: any) => ({
      ...prev,
      mode: prev.mode === "map" ? "location" : "map",
      // We also reset the filters when toggling off
      showHalts: prev.mode === "map" ? false : prev.showHalts,
      showDeviations: prev.mode === "map" ? false : prev.showDeviations,
    }));
  };

  const calculateTotalHaltDuration = (data: any[]) => {
    const totalMinutes = data.reduce(
      (sum, halt) => sum + (halt.halt_duration || 0),
      0
    );
    const d = Math.floor(totalMinutes / (60 * 24));
    const h = Math.floor((totalMinutes % (60 * 24)) / 60);
    const m = Math.floor(totalMinutes % 60);

    let res = "";
    if (d > 0) res += `${d}d `;
    res += `${h}h ${m}m total`;
    return res;
  };

  const findLongestHalt = (data: any[]) => {
    if (data.length === 0) return "N/A";
    const longestHalt = data.reduce((longest, current) => {
      return (current.halt_duration || 0) > (longest.halt_duration || 0)
        ? current
        : longest;
    }, data[0]);

    const durationInMinutes = longestHalt.halt_duration; // Convert seconds to minutes
    const durationHours = Math.floor(durationInMinutes / 60);

    // FIX: Using Math.floor() to prevent rounding up and get the correct minute value.
    const remainingMinutes = Math.floor(durationInMinutes % 60);

    const durationText = `${durationHours}h ${remainingMinutes}m`;
    const address = longestHalt.address || "Unknown location";

    return {
      duration: durationText,
      address: address.split(",")[0],
    };
  };

  const isJSL = apiData?.shipper?._id === "694b847f2a7c87efd3fe4f09";
  const displayHaltData = useMemo(() => {
    if (isJSL) {
      return haltData.filter((halt: any) => (halt.halt_duration || 0) >= 20);
    }
    return haltData;
  }, [haltData, isJSL]);

  const totalStoppagesCount = displayHaltData.length;
  const totalHaltMinutes = displayHaltData.reduce(
    (sum, halt) => sum + (halt.halt_duration || 0),
    0
  );
  const totalHaltDurationText = calculateTotalHaltDuration(displayHaltData);
  const longestHaltData = findLongestHalt(displayHaltData);
  const pickupLocations = apiData?.pickups || [];
  const deliveryLocations = apiData?.deliveries || [];
  const originLocation = pickupLocations?.[0];
  const intermediateStops = pickupLocations.slice(1);
  const finalDestination = deliveryLocations?.[deliveryLocations.length - 1];
  const lastDelivery = apiData?.deliveries?.[apiData.deliveries.length - 1];
  // Add these variables before the 'return' statement
  const totalDistanceKm = Math.round(
    (apiData?.estimated?.distance || 0) / 1000
  );
  const travelledDistanceKm = Math.round(
    (apiData?.trip_tracker?.travelled_distance || 0) / 1000
  );
  const remainingDistanceKm = Math.max(0, totalDistanceKm - travelledDistanceKm);
  const progressPercentage =
    totalDistanceKm > 0 ? (travelledDistanceKm / totalDistanceKm) * 100 : 0;
  // Add this new function to calculate the on-time percentage
  // const getOnTimePercentage = (startDate: string, eta: string, actualDelivery: string) => {
  //   const start = new Date(startDate);
  //   const etaDate = new Date(eta);
  //   const actualDate = new Date(actualDelivery);

  //   // Fallback if dates are invalid
  //   if (isNaN(start.getTime()) || isNaN(etaDate.getTime()) || isNaN(actualDate.getTime())) {
  //     return 0;
  //   }

  //   const tatMs = etaDate.getTime() - start.getTime(); // promised duration
  //   const actualMs = actualDate.getTime() - start.getTime(); // actual duration

  //   if (tatMs <= 0 || actualMs <= 0) {
  //     return 0; // Invalid input
  //   }

  //   let percentage = (tatMs / actualMs) * 100;
  //   if (percentage > 100) percentage = 100; // cap at 100%

  //   return Math.round(percentage); // clean integer %
  // };
  const getOnTimePercentage = (shipmentData: any, actualDelivery?: string) => {
    const start = new Date(shipmentData?.pickup_date);
    const etaDate = new Date(shipmentData?.delivery_date);
    const endDate = actualDelivery ? new Date(actualDelivery) : new Date();

    const numberOfDays = Math.ceil(
      (endDate.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)
    );
    const etaDays = Math.ceil(
      (etaDate.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)
    );

    // Distance calculations
    const traveled_distance =
      shipmentData?.trip_tracker?.travelled_distance || 0;
    const estimated_distance = shipmentData?.estimated?.distance || 0;
    const averageDistanceDayRun = shipmentData?.dayRun?.avg_distance || 0;

    // Use dayRun average if available, otherwise calculate from traveled distance
    const dailyDistanceCapacity =
      averageDistanceDayRun > 0
        ? averageDistanceDayRun
        : traveled_distance > 0 && numberOfDays > 0
          ? traveled_distance / 1000 / numberOfDays
          : 0;

    // Calculate remaining distance
    const remaining_distance = Math.max(
      0,
      estimated_distance / 1000 - traveled_distance / 1000
    );

    // Predict days needed to complete remaining distance
    const predictedDaysToComplete =
      dailyDistanceCapacity > 0
        ? Math.ceil(remaining_distance / dailyDistanceCapacity)
        : 0;

    const currentDate = new Date();
    const predictedCompletionDate = new Date(
      currentDate.getTime() + predictedDaysToComplete * 24 * 60 * 60 * 1000
    );

    const isDelivered = shipmentData?.latest_status === "CPTD";
    const deliveryDate = isDelivered ? endDate : predictedCompletionDate;

    // Calculate progress percentages
    const timeProgress = numberOfDays / etaDays;
    const distanceProgress =
      estimated_distance > 0 ? traveled_distance / estimated_distance : 0;
    const timeProgressPercent = Math.round(timeProgress * 100);
    const distanceProgressPercent = Math.round(distanceProgress * 100);

    // Calculate days remaining
    const daysRemainingToETA = Math.max(
      0,
      Math.ceil(
        (etaDate.getTime() - currentDate.getTime()) / (1000 * 60 * 60 * 24)
      )
    );

    let onTimePercentage: number;
    let prediction: "early" | "on-time" | "delayed";
    let context: string;

    if (isDelivered) {
      const deliveryDelay =
        Math.max(0, deliveryDate.getTime() - etaDate.getTime()) /
        (1000 * 60 * 60 * 24);
      onTimePercentage =
        deliveryDelay === 0 ? 100 : Math.max(0, 100 - deliveryDelay * 10);

      if (deliveryDelay === 0) {
        prediction = "on-time";
        context = "Delivered exactly on schedule";
      } else if (endDate < etaDate) {
        prediction = "early";
        const earlyDays = Math.ceil(
          (etaDate.getTime() - endDate.getTime()) / (1000 * 60 * 60 * 24)
        );
        context = `Delivered ${earlyDays} day${earlyDays > 1 ? "s" : ""} early`;
      } else {
        prediction = "delayed";
        const lateDays = Math.ceil(deliveryDelay);
        context = `Delivered ${lateDays} day${lateDays > 1 ? "s" : ""} late`;
      }
    } else {
      // For ongoing shipments
      if (distanceProgress >= timeProgress) {
        onTimePercentage = Math.min(
          100,
          80 + 20 * (distanceProgress / timeProgress)
        );
      } else {
        const behindRatio = timeProgress / Math.max(distanceProgress, 0.1);
        onTimePercentage = Math.max(0, 80 / behindRatio);
      }

      // Predict delivery outcome
      const predictedDelayDays = predictedDaysToComplete - daysRemainingToETA;

      if (predictedDelayDays <= 0) {
        prediction = "early";
        const earlyDays = Math.abs(predictedDelayDays);
        if (earlyDays === 0) {
          prediction = "on-time";
          context = `${distanceProgressPercent}% complete • On track for on-time delivery`;
        } else {
          context = `${distanceProgressPercent}% complete • Expected ${earlyDays} day${earlyDays > 1 ? "s" : ""
            } early`;
        }
      } else {
        prediction = "delayed";
        context = `${distanceProgressPercent}% complete • Expected ${predictedDelayDays} day${predictedDelayDays > 1 ? "s" : ""
          } delay`;
      }

      // Add performance context
      if (distanceProgress > timeProgress) {
        const performanceRatio = distanceProgress / timeProgress;
        if (performanceRatio > 1.2) {
          context += ` • Excellent progress`;
        } else {
          context += ` • Good progress`;
        }
      } else if (distanceProgress < timeProgress * 0.8) {
        context += ` • Behind schedule`;
      }
    }

    return {
      onTimePercentage: Math.round(onTimePercentage * 100) / 100,
      prediction,
      context,
      details: {
        distanceProgress: distanceProgressPercent,
        timeProgress: timeProgressPercent,
        daysRemaining: daysRemainingToETA,
        predictedDaysToComplete,
        isDelivered,
      },
    };
  };

  // Now you can call this function with your API data
  const onTimePercentage = getOnTimePercentage(
    apiData,
    finalDestination?.arrived_at || finalDestination?.finished_at
  );
  const isSimActive = apiData?.trip_tracker?.methods?.includes("SIM");
  const isGpsActive = apiData?.trip_tracker?.methods?.includes("GPS");
  const isAppActive = apiData?.trip_tracker?.methods?.includes("APP");
  // Add these variables before the `return` statement
  const totalWeight =
    apiData?.invoices?.reduce((sum: number, invoice: Invoice) => {
      return sum + (invoice.total_gross_weight || 0);
    }, 0) || null;

  const totalQuantity =
    apiData?.invoices?.reduce((sum: number, invoice: Invoice) => {
      return sum + (invoice.total_nop || 0);
    }, 0) || null;


  return (
    <div className={`dashboard-container ${isTimelineDocked ? "collapsed-sidebar" : ""}`}>
      {loading ? (
        <div className="loading-overlay">
          <div className="spinner"></div>
          <p>Loading ...</p>
        </div>
      ) : (
        <>
          {/* Header */}
          <header className="header">
            <div className="header-content">
              <div className="header-logo-section">
                <div className="header-logo-container">
                  <Image
                    src="/SmartTruck_tracker.svg"
                    alt="logo"
                    width={150}
                    height={40}
                    className="header-logo-img"
                  />
                </div>
                {/* <div className="logo-icon-wrapper tooltip"> */}
                {/* <Truck className="logo-icon" /> */}
                {/* <NextImage src="/assets/SmartTruck_tracker.svg" alt="Truck Logo" width={40} height={40} /> */}
                {/* <span className="tooltip-content">SmartTruck Dashboard</span> */}

                {/* </div> */}
                {/* <div>
              <h1 className="logo-title">SmartTruck</h1>
              <p className="logo-subtitle">TRIP TRACKER</p>
            </div> */}
                <div className="header-customer-info">
                  <div className="customer-icon-wrapper">
                    <Building2 className="customer-icon" />
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div
                      className="customer-name"
                      title={isSupplierView
                        ? (apiData?.supplier?.parent_name || "")
                        : (lastDelivery?.location?.name || "")}
                    >
                      {isSupplierView
                        ? (() => {
                          // const shortCode =
                          //   apiData?.shipper?.parent?.short_code ||
                          //   apiData?.supplier?.parent?.short_code ||
                          //   apiData?.supplier?.short_code;
                          return apiData?.supplier?.parent_name
                            ? toTitleCase(apiData.supplier.parent_name)
                            // ? `${shortCode ? `${shortCode} - ` : ""}${toTitleCase(
                            //   apiData.supplier.parent_name
                            // )}`
                            : "N/A";
                        })()
                        : [
                          lastDelivery?.location?.reference,
                          toTitleCase(lastDelivery?.location?.name || ""),
                        ]
                          .filter(Boolean)
                          .join(" - ") || "N/A"}
                    </div>
                    <div className="customer-role">
                      {isSupplierView ? "Supplier" : "Customer"}
                    </div>
                  </div>
                </div>
              </div>
              <div className="header-actions">
                <div className="header-action-item refresh-button-container">
                  <button
                    className="refresh-button tooltip"
                    onClick={handleRefresh}
                  >
                    <RefreshCw className="refresh-icon" />
                    {/* <span className="tooltip-content">Refresh Data</span> */}
                  </button>
                </div>
                <div className="header-eta">
                  <div className="eta-dot"></div>
                  <span>ETA: {formatEta(apiData?.delivery_date)}</span>
                </div>
                <div className="shipment-id tooltip">
                  <span>{apiData?.others?.sap_shipment_no || apiData?.SIN || "N/A"}</span>
                  {/* <span className="tooltip-content">Shipment ID</span> */}
                </div>
                <div className="tracking-icons">
                  {apiData?.trip_tracker?.methods?.includes("GPS") && (
                    <div className="icon-wrapper bg-green tooltip">
                      <Satellite className="icon" />
                      <span className="tooltip-content">GPS Active</span>
                    </div>
                  )}
                  {apiData?.trip_tracker?.methods?.includes("APP") && (
                    <div className="icon-wrapper bg-orange tooltip">
                      <Smartphone className="icon" />
                      <span className="tooltip-content">Mobile Tracking</span>
                    </div>
                  )}
                  {apiData?.trip_tracker?.methods?.includes("SIM") && (
                    <div className="icon-wrapper bg-purple tooltip">
                      <svg
                        className="icon"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path d="M2 3a1 1 0 011-1h2.153a1 1 0 01.986.836l.74 4.435a1 1 0 01-.54 1.06l-1.548.773a11.037 11.037 0 006.105 6.105l.774-1.548a1 1 0 011.059-.54l4.435.74a1 1 0 01.836.986V17a1 1 0 01-1 1h-2C7.82 18 2 12.18 2 5V3z" />
                      </svg>
                      <span className="tooltip-content">SIM Tracking</span>
                    </div>
                  )}
                  {/* Replace your old phone icon block with this one */}
                  <div className="icon-wrapper bg-blue  tooltip">
                    <svg
                      className="icon"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path d="M14 7h5v11h-5V7zm-1-1.5l3-2h2.5l3 2H13zm2 3h3v3h-3V9z" />
                      <path d="M1 18h18v-1H1v1zm3-1v-8h1v8H4zm4 0v-8h1v8H8zm4 0v-8h1v8h-1z" />
                      <path d="M13.5 9.5l-11-4v-1l11 4v1z" />
                    </svg>
                    <span className="tooltip-content">FASTag</span>
                  </div>
                </div>
                <span className={`status-badge ${statusClass} tooltip`}>
                  {shipmentStatus}
                  <span className="tooltip-content">Shipment Status</span>
                </span>
                <div className="desktop-only-print">
                  <button
                    className="print-action-button"
                    onClick={() => window.print()}
                  >
                    <Printer className="print-action-icon" />
                    Print
                  </button>
                </div>
                <div className="desktop-only-help">
                  <HelpModal shipmentId="UHR0002-8" driverPhone="8660578908">
                    <button className="help-button">
                      <MessageCircle className="help-icon" />
                      Get Help
                    </button>
                  </HelpModal>
                </div>
              </div>
            </div>
          </header>

          {docModal.open && (
            <>
              {/* Backdrop - click to close */}
              <div
                className="modal-backdrop"
                onClick={() => setDocModal({ open: false })}
              />

              {/* Modal */}
              <div
                className="modal-content doc-modal"
                role="dialog"
                aria-modal="true"
                aria-label={docModal.doc?.name || "Document"}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Top row: title + close chip */}
                <div className="modal-top">
                  <div className="modal-title">
                    <ImageIcon className="modal-title-icon" />
                    <span>{docModal.doc?.name || "ePOD"}</span>
                  </div>

                  {/* close chip at top-right */}
                  <button
                    className="modal-close-chip"
                    onClick={() => setDocModal({ open: false })}
                    type="button"
                  >
                    {/* Close */}
                    <X className="modal-close-icon" />
                  </button>
                </div>

                {/* thin separator under title */}
                <hr className="modal-separator" />

                {/* Fixed-height image frame */}
                {/* Fixed-height image frame */}
                <div className="doc-image-frame">
                  {isPdfLoading && (
                    <div className="pdf-loader">
                      <div className="spinner"></div>
                      <span>Loading ePOD...</span>
                    </div>
                  )}

                  {docModal.doc?.url.match(/\.(jpeg|jpg|gif|png|webp)$/i) ? (
                    <img
                      src={docModal.doc.url}
                      alt={docModal.doc.name}
                      onLoad={() => setIsPdfLoading(false)}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "contain",
                        display: isPdfLoading ? "none" : "block",
                      }}
                    />
                  ) : (
                    <iframe
                      // HIGHLIGHT: Changed src to use Google Docs Viewer
                      src={`https://docs.google.com/gview?url=${docModal.doc?.url}&embedded=true`}
                      width="100%"
                      height="100%"
                      title={docModal.doc?.name}
                      style={{ border: "none" }}
                    />)}
                </div>

                {/* Centered download button */}
                <div className="modal-buttons-container">
                  <a className="modal-button" href={docModal.doc?.url} download>
                    <Download className="modal-button-icon" />
                    <span>Download</span>
                  </a>
                </div>
              </div>
            </>
          )}

          {/* ADDED — top-right confirmation popover */}

          {confirm.open && (
            <>
              <div className="map-confirm-backdrop" onClick={closeConfirm} />

              <div
                className="map-confirm-popover"
                role="dialog"
                aria-modal="true"
                aria-label={
                  confirm.kind === "deviation"
                    ? "Confirm deviations"
                    : "Confirm stoppages"
                }
              >
                <button
                  className="map-confirm-close"
                  onClick={closeConfirm}
                  aria-label="Close"
                  title="Close"
                  style={{
                    position: "absolute",
                    top: 10,
                    right: 12,
                    background: "transparent",
                    border: 0,
                    cursor: "pointer",
                    fontSize: 18,
                    color: "#6b7280",
                  }}
                >
                  ✕
                </button>
                {/* <hr className="modal-separator" /> */}

                <div className="map-confirm-title">
                  {confirm.kind === "deviation" ? (
                    <>
                      Are you sure you want to see number of deviations
                      <br /> on the map?
                    </>
                  ) : (
                    <>
                      Are you sure you want to see number of stoppages
                      <br /> on the map?
                    </>
                  )}
                </div>

                <div
                  className="map-confirm-actions"
                  style={{
                    display: "flex",
                    gap: 55,
                    justifyContent: "center",
                    marginTop: "50px",
                  }}
                >
                  <button className="btn btn-primary" onClick={confirmYes}>
                    Yes
                  </button>
                  <button className="btn btn-ghost" onClick={closeConfirm}>
                    No
                  </button>
                </div>
              </div>
            </>
          )}

          {isMapFull && (
            <>
              <div className="mapfs-backdrop" onClick={handleExitFullScreen} />
              <div className="mapfs-shell">
                <button
                  className="mapfs-exit-btn"
                  onClick={handleExitFullScreen}
                >
                  <X size={16} /> {/* Using the X icon */}
                  Exit
                </button>
                <div className="mapfs-card">
                  <KeplerMap
                    showGPSRoute
                    showDeviations={showDeviationsOnMap}
                    setShowDeviations={() =>
                      setShowDeviationsOnMap((prev) => !prev)
                    }
                    // showHaltPoints={showHaltPointsOnMap}
                    showHaltPoints={showHaltPointsOnMap}
                    showStoppages={showStoppagesOnMap}
                    showGeofence
                    isFullscreen
                    isSatelliteView={isSatelliteViewLocal}
                    onToggleSatellite={handleToggleTheme}
                    onToggleFullscreen={() => setIsMapFull(false)}
                    unique_code={uniqueCode}
                    geoFenceData={apiData?.geo_fence}
                    tripTrackerMethods={apiData?.trip_tracker?.methods || []}
                    shipmentData={apiData}
                    isSupplier={isSupplierView}
                    hasGoEvent={hasGoEvent}
                    showInfoCards={showInfoCards}
                    setShowInfoCards={setShowInfoCards}
		    selectedHaltId={selectedHaltId}
                    onHaltSelected={setSelectedHaltId}
                  // apiData={apiData}
                  // tollHistoryData={tollHistoryData}
                  // haltData={haltData}
                  // timelineData={timelineData}
                  // mapPoints={mapPoints}
                  />
                </div>
              </div>
            </>
          )}

          <div className="main-content">
            <div className="main-grid">
              {/* Left Sidebar */}
              <div className="sidebar-left">
                <div
                  className={`card ${collapsedSections.info ? "collapsed" : ""
                    }`}
                >
                  <div className="card-header">
                    {/* NEW — Tabs, same pattern as your timeline tabs */}
                    <div className="tab-container">
                      {!isSupplierView && (
                        <>
                          <button
                            className={`tab-button ${activeInfoTab === "vehicle" ? "active" : ""
                              }`}
                            onClick={() => setActiveInfoTab("vehicle")}
                          >
                            <Truck className="card-icon" />
                            Vehicle
                          </button>
                          <button
                            className={`tab-button ${activeInfoTab === "metadata" ? "active" : ""
                              }`}
                            onClick={() => setActiveInfoTab("metadata")}
                          >
                            <Package className="tab-icon" />
                            Metadata
                          </button>
                        </>
                      )}
                      {isSupplierView && (
                        <div
                          className="card-title"
                          style={{
                            fontWeight: 600,
                            fontSize: "14px",
                            padding: "8px 12px",
                          }}
                        >
                          Shipment Details
                        </div>
                      )}
                    </div>

                    <button
                      className="collapse-button"
                      onClick={() => toggleSection("info")}
                    >
                      {collapsedSections.info ? (
                        <ChevronDown className="collapse-icon" />
                      ) : (
                        <ChevronUp className="collapse-icon" />
                      )}
                    </button>
                  </div>

                  {!collapsedSections.info && (
                    <div className="card-content">
                      {isSupplierView ? (
                        <div className="vehicle-driver-details">
                          <div className="detail-item">
                            <span className="detail-label">Vehicle No</span>
                            <span className="detail-value">
                              {apiData?.driver?.vehicle_no || "N/A"}
                            </span>
                          </div>
                          {!isSupplierView && (
                            <>
                              <div className="detail-item">
                                <span className="detail-label">Transporter</span>
                                <span className="detail-value">
                                  {apiData?.carrier?.parent_name || apiData?.carrier?.name || "N/A"}
                                </span>
                              </div>
                              {apiData?.carrier?.support_no && (
                                <div className="detail-item">
                                  <span className="detail-label">Transporter Support Number</span>
                                  <span className="detail-value">
                                    {apiData.carrier.support_no}
                                  </span>
                                </div>
                              )}
                            </>
                          )}
                          <div className="detail-item">
                            <span className="detail-label">Driver Name</span>
                            <span className="detail-value">
                              {toTitleCase(apiData?.driver?.name) || "N/A"}
                            </span>
                          </div>
                          <div className="detail-item">
                            <span className="detail-label">Mobile Number</span>
                            <span className="detail-value">
                              {apiData?.driver?.mobile2 || apiData?.driver?.mobile || "N/A"}
                            </span>
                          </div>
                          <div className="detail-item-group">
                            <div className="detail-item">
                              <span className="detail-label">PO Number</span>
                              <div className="detail-value-with-action">
                                <div className="stacked-values">
                                  <span className="detail-value">
                                    {poArray[0] || "N/A"}
                                  </span>
                                  {showAllPOs &&
                                    poArray.slice(1).map((po: string, idx: number) => (
                                      <span
                                        key={`po-${idx}`}
                                        className="detail-value"
                                      >
                                        {po}
                                      </span>
                                    ))}
                                </div>
                                {poArray.length > 1 && (
                                  <button
                                    className="expand-action-btn-circular"
                                    onClick={() => setShowAllPOs(!showAllPOs)}
                                  >
                                    {showAllPOs ? (
                                      <MinusIcon size={16} />
                                    ) : (
                                      <PlusIcon size={16} />
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="detail-item-group">
                            <div className="detail-item">
                              <span className="detail-label">eWay Bills</span>
                              <div className="detail-value-with-action">
                                <div className="stacked-values">
                                  <span className="detail-value">
                                    {apiData?.eway_bill?.[0]?.eway || "N/A"}
                                  </span>
                                  {showAllEwayBills &&
                                    apiData?.eway_bill
                                      ?.slice(1)
                                      .map((eb: any, idx: number) => (
                                        <span
                                          key={`eb-${idx}`}
                                          className="detail-value"
                                        >
                                          {eb.eway}
                                        </span>
                                      ))}
                                </div>
                                {apiData?.eway_bill?.length > 1 && (
                                  <button
                                    className="expand-action-btn-circular"
                                    onClick={() => setShowAllEwayBills(!showAllEwayBills)}
                                  >
                                    {showAllEwayBills ? (
                                      <MinusIcon size={16} />
                                    ) : (
                                      <PlusIcon size={16} />
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="detail-item">
                              <span className="detail-label">Expiry</span>
                              <div className="stacked-values">
                                <span className="detail-value">
                                  {formatTimestamp(
                                    apiData?.eway_bill?.[0]?.expiry,
                                    "date"
                                  ) || "N/A"}
                                </span>
                                {showAllEwayBills &&
                                  apiData?.eway_bill
                                    ?.slice(1)
                                    .map((eb: any, idx: number) => (
                                      <span
                                        key={`eb-exp-${idx}`}
                                        className="detail-value"
                                      >
                                        {formatTimestamp(eb.expiry, "date")}
                                      </span>
                                    ))}
                              </div>
                            </div>
                          </div>
                          <div className="detail-item">
                            <span className="detail-label">Material</span>
                            <span className="detail-value">
                              {apiData?.materials?.[0]?.name || "N/A"}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <>
                          {activeInfoTab === "vehicle" && (
                            /* MOVED FROM OLD "Vehicle & Driver" CARD — no changes inside */
                            <div className="vehicle-driver-details">
                              <div className="detail-item">
                                <span className="detail-label">Driver Name</span>
                                <span className="detail-value">
                                  {toTitleCase(apiData?.driver?.name) || "N/A"}
                                </span>
                              </div>
                              <div className="detail-item">
                                <span className="detail-label">Mobile No</span>
                                <span className="detail-value">
                                  {apiData?.driver?.mobile2 || apiData?.driver?.mobile || "N/A"}
                                </span>
                              </div>
                              <div className="detail-item">
                                <span className="detail-label">Vehicle No</span>
                                <span className="detail-value">
                                  {apiData?.driver?.vehicle_no || "N/A"}
                                </span>
                              </div>
                              <div className="detail-item">
                                <span className="detail-label">GPS Provider</span>
                                <span className="detail-value">
                                  {toTitleCase(
                                    apiData?.driver?.gps?.provider ||
                                    apiData?.gps?.provider ||
                                    apiData?.driver?.vehicle?.gps?.provider
                                  ) || "N/A"}
                                </span>
                              </div>
                              <div className="detail-item">
                                <span className="detail-label">Type</span>
                                <span className="detail-value">
                                  {apiData?.driver?.vehicle_type?.name || "N/A"}
                                </span>
                              </div>
                              <div className="detail-item">
                                <span className="detail-label">Transporter</span>
                                <span className="detail-value">
                                  {apiData?.carrier?.parent_name
                                    ? `${apiData.carrier.parent_name} - ${toTitleCase(
                                      apiData.carrier.name
                                    )}`
                                    : (apiData?.carrier?.name || "N/A")}
                                </span>
                              </div>
                              {apiData?.carrier?.support_no && (
                                <div className="detail-item">
                                  <span className="detail-label">Transporter Support Number</span>
                                  <span className="detail-value">
                                    {apiData.carrier.support_no}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}

                          {activeInfoTab === "metadata" && (
                            /* MOVED FROM OLD "Trip Metadata" CARD — no changes inside */
                            <div className="metadata-details">
                              <div className="detail-item">
                                <div className="detail-label">
                                  {isSupplierView ? "Supplier" : "Customer"}
                                </div>

                                <div className="detail-value">
                                  {isSupplierView
                                    ? apiData?.supplier?.parent_name
                                      ? (() => {
                                        // const shortCode =
                                        //   apiData.shipper?.parent?.short_code ||
                                        //   apiData.supplier?.parent?.short_code;
                                        return toTitleCase(apiData.supplier.parent_name);
                                        // return `${shortCode ? `${shortCode} - ` : ""}${toTitleCase(
                                        //   apiData.supplier.parent_name
                                        // )}`;
                                      })()
                                      : "N/A"
                                    : [
                                      lastDelivery?.location?.reference,
                                      toTitleCase(lastDelivery?.location?.name || ""),
                                    ]
                                      .filter(Boolean)
                                      .join(" - ") || "N/A"}
                                </div>
                              </div>
                              <div className="detail-item">
                                <div className="detail-label">Shipper</div>
                                <div className="detail-value">
                                  {" "}
                                  {`${apiData?.shipper?.parent_name} (${toTitleCase(
                                    apiData?.shipper?.name
                                  )})` || "N/A"}
                                </div>
                              </div>
                              <div className="detail-item">
                                <div className="detail-label">Material</div>
                                <div className="detail-value">
                                  {apiData?.materials?.[0]?.name ||
                                    "N/A"}
                                </div>
                              </div>
                              <div className="detail-item">
                                <div className="detail-label">Weight</div>
                                <div className="detail-value">
                                  {" "}
                                  {totalWeight !== null
                                    ? totalWeight.toFixed(2)
                                    : "N/A"}
                                  {" MT"}
                                </div>
                              </div>
                              <div className="detail-item">
                                <span className="detail-label">Day run</span>
                                <span className="detail-value">
                                  {apiData?.dayrun?.avg_distance
                                    ? `${apiData.dayrun.avg_distance.toFixed(2)} Km`
                                    : "N/A"}
                                </span>
                              </div>
                              {/* <div className="detail-item">
                                <div className="detail-label">Quantity</div>
                                <div className="detail-value">
                                  {" "}
                                  {totalQuantity !== null ? totalQuantity : "N/A"}
                                  {" MT"}
                                </div>
                              </div> */}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
                <div
                  className={`card ${collapsedSections.locations ? "collapsed" : ""
                    }`}
                >
                  <div className="card-header">
                    <div className="card-title">
                      <MapPin className="card-icon" />
                      <span>Locations</span>
                    </div>
                    <button
                      className="collapse-button"
                      onClick={() => toggleSection("locations")}
                    >
                      {collapsedSections.locations ? (
                        <ChevronDown className="collapse-icon" />
                      ) : (
                        <ChevronUp className="collapse-icon" />
                      )}
                    </button>
                  </div>

                  {!collapsedSections.locations && (
                    <div className="card-content">
                      {/* ORIGIN (unchanged) */}
                      <div
                        className="location-item origin"
                        style={{ position: "relative" }}
                      >
                        <div className="location-icon-wrapper">
                          <div className="location-icon origin-icon">
                            <span style={{ fontSize: "11px", fontWeight: "800", color: "white" }}>P1</span>
                          </div>
                        </div>
                        <div className="location-details">
                          <div className="location-type">{isSupplierView ? "Source city" : "Origin"}</div>
                          <div className="location-name-bold">
                            {isSupplierView
                              ? toTitleCase(originLocation?.location?.city || "N/A")
                              : (
                              (isJslOutboundShipment(apiData?.shipper, apiData?.deliveries) && !!apiData?.others?.sap_shipment_no)
                                  ? "JSL - Jajpur"
                                  : (
                                    <>
                                      {originLocation?.location?.reference && (
                                        <span>{originLocation.location.reference} - </span>
                                      )}
                                      {toTitleCase(originLocation?.location?.name || "N/A")}
                                    </>
                                  )
                              )}
                          </div>
                          {!isSupplierView && (
                            <div className="location-address">
                              {[
                                originLocation?.location?.area,
                                originLocation?.location?.city,
                                originLocation?.location?.pincode || originLocation?.location?.pin_code
                              ].filter(Boolean).join(", ")}
                            </div>
                          )}

                          {/* Gate In Time */}

                          <div className="location-time">
                            <Clock className="time-icon" />
                            <span>{isSupplierView ? "Arrived at Source: " : "Gate In: "}{pickGateInTime ? formatTimestamp(pickGateInTime) : "N/A"}</span>
                          </div>


                          {/* Gate Out Time */}

                          <div className="location-time">
                            <Clock className="time-icon" />
                            <span>{isSupplierView ? "Dispatched from Source: " : "Gate Out: "}{pickGateOutTime ? formatTimestamp(pickGateOutTime) : "N/A"}</span>
                          </div>


                          {/* <div className="location-time">
                            <Clock className="time-icon" />
                            <span>{formatTimestamp(originLocation?.finished_at)}</span>
                          </div> */}
                        </div>
                        {intermediates.length > 0 && (
                          <button
                            className={`more-badge origin-badge ${showAllStops ? "active" : ""}`}
                            onClick={() => setShowAllStops(!showAllStops)}
                            aria-label={showAllStops ? "Hide stops" : `Show ${intermediates.length} more stops`}
                            title={showAllStops ? "Hide stops" : `Show ${intermediates.length} more stops`}
                            style={{
                              position: "absolute",
                              top: "14px",
                              right: "14px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              minWidth: "24px",
                              height: "24px",
                              padding: "0 6px",
                              borderRadius: "12px",
                              cursor: "pointer",
                              border: "none",
                              zIndex: 10
                            }}
                          >
                            {showAllStops ? <MinusIcon size={14} /> : `${intermediates.length}+`}
                          </button>
                        )}
                      </div>

                      {/* ADDITIONAL PICKUPS (Inline) */}
                      {showAllStops && (
                        <div className="additional-locations-container">
                          {intermediates.map((s, index) => (
                            <div
                              key={s.id || `pickup-inline-${index}`}
                              className="location-item origin additional-inline"
                            >
                              <div className="location-icon-wrapper">
                                <div className="location-icon origin-icon">
                                  <span style={{ fontSize: "11px", fontWeight: "800", color: "white" }}>P{index + 2}</span>
                                </div>
                              </div>
                              <div className="location-details">
                                <div className="location-type">Pickup</div>
                                <div className="location-name-bold">
                                  {[
                                    s.reference,
                                    toTitleCase(s.name)
                                  ].filter(Boolean).join(" - ") || "N/A"}
                                </div>
                                <div className="location-address">{s.area}</div>
                                <div className="location-time">
                                  <Clock className="time-icon" size={14} />
                                  <span>Gate In: {s.arrived_at ? formatTimestamp(s.arrived_at) : "N/A"}</span>
                                </div>
                                <div className="location-time">
                                  <Clock className="time-icon" size={14} />
                                  <span>Gate Out: {s.finished_at ? formatTimestamp(s.finished_at) : "N/A"}</span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* ADDITIONAL DESTINATIONS (Inline) */}
                      {showAllDests && (
                        <div className="additional-locations-container">
                          {destinations.map((d, index) => (
                            <div
                              key={d.id || `dest-inline-${index}`}
                              className="location-item destination additional-inline"
                              style={{ position: "relative" }}
                            >
                              <div className="location-icon-wrapper">
                                <div className="location-icon destination-icon">
                                  <span style={{ fontSize: "11px", fontWeight: "800", color: "white" }}>D{index + 1}</span>
                                </div>
                              </div>
                              <div className="location-details">
                                <div className="location-type">
                                  {isSupplierView ? "Destination city" : "Destination"}
                                </div>
                                <div className="location-name-bold">
                                  {[
                                    d.reference,
                                    toTitleCase(d.name)
                                  ].filter(Boolean).join(" - ") || "N/A"}
                                </div>
                                <div className="location-address">{d.area}</div>
                                <div className="location-time">
                                  <Clock className="time-icon" size={14} />
                                  <span>{isSupplierView ? "Reached Destination: " : "Customer Location In: "}{d.arrived_at ? formatTimestamp(d.arrived_at) : "N/A"}</span>
                                </div>
                                <div className="location-time">
                                  <Clock className="time-icon" size={14} />
                                  <span>Customer Location Out: {d.finished_at ? formatTimestamp(d.finished_at) : "N/A"}</span>
                                </div>
                              </div>
                              {index === 0 && (
                                <button
                                  className="more-badge dest-badge active"
                                  onClick={() => setShowAllDests(false)}
                                  aria-label="Hide destinations"
                                  title="Hide destinations"
                                  style={{
                                    position: "absolute",
                                    top: "14px",
                                    right: "14px",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    minWidth: "24px",
                                    height: "24px",
                                    padding: "0 6px",
                                    borderRadius: "12px",
                                    cursor: "pointer",
                                    border: "none",
                                    zIndex: 10
                                  }}
                                >
                                  <MinusIcon size={14} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* FINAL DESTINATION (always visible at bottom) */}

                      {(finalDestination || isSupplierView) && (
                        <div
                          className="location-item destination"
                          style={{ position: "relative" }}
                        >
                          <div className="location-icon-wrapper">
                            <div className="location-icon destination-icon">
                              <span style={{ fontSize: "11px", fontWeight: "800", color: "white" }}>D{deliveryLocations.length}</span>
                            </div>
                          </div>
                          <div className="location-details">
                            <div className="location-type">
                              {isSupplierView ? "Destination city" : "Destination"}
                            </div>
                            <div className="location-name-bold">
                              {isSupplierView
                                ? "JSL Jajpur"
                                : (
                                  <>
                                    {finalDestination?.location?.reference && (
                                      <span>{finalDestination.location.reference} - </span>
                                    )}
                                    {toTitleCase(finalDestination?.location?.name || "N/A")}
                                  </>
                                )}
                            </div>
                            {!isSupplierView && (
                              <div className="location-address">
                                {[
                                  finalDestination?.location?.area,
                                  finalDestination?.location?.city,
                                  finalDestination?.location?.pincode || finalDestination?.location?.pin_code
                                ].filter(Boolean).join(", ")}
                              </div>
                            )}

                            {/* {dropGateInTime && (
                              <div className="location-time">
                                <Clock className="time-icon" />
                                <span>
                                  {isSupplierView ? "Reached Destination: " : "Customer Location In: "}
                                  {formatTimestamp(dropGateInTime) || "N/A"}
                                </span>
                              </div>
                            )} */}

                            <div className="location-time">
                              <Clock className="time-icon" />
                              <span>{isSupplierView ? "Reached Destination: " : "Customer Location In: "}{dropGateInTime ? formatTimestamp(dropGateInTime) : "N/A"}</span>
                            </div>

                            {/* Gate Out Time */}

                            <div className="location-time">
                              <Clock className="time-icon" />
                              <span>Customer Location Out: {dropGateOutTime ? formatTimestamp(dropGateOutTime) : "N/A"}</span>
                            </div>

                          </div>
                          {destinations.length > 0 && !showAllDests && (
                            <button
                              className="more-badge dest-badge"
                              onClick={() => setShowAllDests(true)}
                              aria-label={`Show ${destinations.length} more destinations`}
                              title={`Show ${destinations.length} more destinations`}
                              style={{
                                position: "absolute",
                                top: "14px",
                                right: "14px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                minWidth: "24px",
                                height: "24px",
                                padding: "0 6px",
                                borderRadius: "12px",
                                cursor: "pointer",
                                border: "none",
                                zIndex: 10
                              }}
                            >
                              {`${destinations.length}+`}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
              {/* Center Section */}
              <div className="center-section">
                {!isSupplierView && (
                  <div className="kpi-strip">
                    {/* <div className="kpi-card early  tooltip" onClick={() => handleKpiClick("eta-delta")}> */}
                    <div
                      className={`kpi-card early tooltip ${openTooltipId === "eta-delta" ? "tooltip-open" : ""
                        }`}
                      onClick={() => handleKpiClick("eta-delta")}
                    >
                      <div className="kpi-icon-badge">
                        <Clock className="kpi-icon" />
                      </div>
                      {(apiData?.latest_status === "CPTD" || apiData?.latest_status === "ALD") ? (
                        <div className="kpi-value" style={{ fontSize: "14px" }}>
                          {" "}
                          {etaDelta.isLate ? "Late by " : "Early by "}
                          {etaDelta.days > 0 && `${etaDelta.days}d `}
                          {etaDelta.hours}h {etaDelta.minutes}m
                        </div>
                      ) : (
                        <div className="kpi-value" style={{ fontSize: "14px" }}>
                          {shipmentStatus}
                        </div>
                      )}

                      <div className="kpi-label">
                        {" "}
                        {apiData?.latest_status === "CPTD" ? "Delivered" : (apiData?.latest_status === "ALD" ? "At Delivery" : "")}
                      </div>
                      <div className="kpi-label">
                        {apiData?.latest_status === "CPTD"
                          ? (lastDelivery?.arrived_at ? formatTimestamp(lastDelivery.arrived_at) : (apiData?.drop_arrived_at ? formatTimestamp(apiData.drop_arrived_at) : (lastDelivery?.finished_at ? formatTimestamp(lastDelivery.finished_at) : (apiData?.drop_finished_at ? formatTimestamp(apiData.drop_finished_at) : "N/A"))))
                          : (apiData?.latest_status === "ALD"
                            ? (lastDelivery?.arrived_at ? `Arrived: ${formatTimestamp(lastDelivery.arrived_at)}` : "At Delivery")
                            : etaHistory.length
                              ? (
                                <span className="eta-compare">
                                  <span className="eta-compare-key">Initial ETA</span>
                                  <span className="eta-compare-val">{formatTimestamp(initialEta)}</span>
                                  <span className="eta-compare-key">Current ETA</span>
                                  <span className="eta-compare-val">{formatTimestamp(currentEta)}</span>
                                </span>
                              )
                              : `ETA: ${formatTimestamp(apiData?.delivery_date)}`)}
                      </div>
                      {apiData?.latest_status !== "CPTD" && apiData?.latest_status !== "ALD" && etaHistory.length > 0 && (
                        <span className={`eta-pill ${currentDelay ? "late" : "on-time"}`}>
                          {currentDelay ? `${currentDelay} Delay` : "On time"}
                        </span>
                      )}
                      
                      {(apiData?.latest_status === "CPTD" || apiData?.latest_status === "ALD") ? (
                        <div className="tooltip-content tooltip-lg">
                          <div className="tooltip-title">ETA Delta</div>

                          <div className="tooltip-row">
                            <span className="tooltip-key">Planned delivery:</span>
                            <span className="tooltip-val">
                              {formatEta(apiData?.delivery_date)}
                            </span>
                          </div>

                          <div className="tooltip-row">
                            <span className="tooltip-key">
                              {(apiData?.latest_status === "ALD" || lastDelivery?.arrived_at || apiData?.drop_arrived_at) ? "Arrival time:" : "Actual delivery:"}
                            </span>
                            <span className="tooltip-val">
                              {formatEta(
                                lastDelivery?.arrived_at || apiData?.drop_arrived_at || lastDelivery?.finished_at || apiData?.drop_finished_at || finalDestination?.finished_at
                              )}
                            </span>
                          </div>

                          <div className="tooltip-row">
                            <span className="tooltip-key">Delta:</span>
                            <span className="tooltip-val">
                              {etaDelta.isLate ? "Late by " : "Early by "}
                              {etaDelta.days > 0 && `${etaDelta.days}d `}
                              {etaDelta.hours}h {etaDelta.minutes}m
                            </span>
                          </div>
                        </div>
                      ) : etaHistory.length > 0 ? (
                        <div className="tooltip-content tooltip-lg eta-history">
                          <div className="tooltip-title">ETA History</div>
                          <div className="eta-history-grid">
                            <span className="eta-history-head">Checked</span>
                            <span className="eta-history-head">ETA</span>
                            <span className="eta-history-head right">Delay</span>
                            {etaHistory.map((e, i) => {
                              const isInitial = e.status === "INITIAL";
                              const delay = isInitial ? "" : formatEtaShift(e.updated_eta, initialEta);
                              const rowClass = `eta-history-cell${isInitial ? " initial" : ""}`;
                              return (
                                <Fragment key={`${e.checked_at}-${e.status}-${i}`}>
                                  <span className={rowClass}>{isInitial ? "Initial" : formatTimestamp(e.checked_at)}</span>
                                  <span className={rowClass}>{formatTimestamp(e.updated_eta)}</span>
                                  <span className={`${rowClass} right ${isInitial ? "" : delay ? "late" : "on-time"}`}>
                                    {isInitial ? "—" : delay || "On time"}
                                  </span>
                                </Fragment>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <></>
                      )}
                    </div>
                    {/* 
          <div className="kpi-card distance tooltip" onClick={() => handleKpiClick("distance-metrics")}> */}
                    <div
                      className={`kpi-card distance tooltip ${openTooltipId === "distance-metrics" ? "tooltip-open" : ""
                        }`}
                      onClick={() => handleKpiClick("distance-metrics")}
                    >
                      <div className="kpi-icon-badge">
                        <Ruler className="kpi-icon" />
                      </div>
                      <div className="kpi-distance-metrics">
                        <div className="distance-grid">
                          <div className="distance-item">
                            <div className="distance-value">
                              {totalDistanceKm}
                            </div>
                            <div className="distance-label">Total (km)</div>
                          </div>
                          <div className="distance-item">
                            <div className="distance-value traveled">
                              {travelledDistanceKm}
                            </div>
                            <div className="distance-label">Travelled (km)</div>
                          </div>
                          <div className="distance-item">
                            <div className="distance-value remaining">
                              {remainingDistanceKm}
                            </div>
                            <div className="distance-label">Remaining (km)</div>
                          </div>
                        </div>
                        <div className="progress-bar">
                          <div
                            className="progress-bar-fill"
                            style={{
                              width: `${Math.min(progressPercentage, 100)}%`,
                              transition: "width 0.8s ease-in-out",
                              background:
                                progressPercentage > 0
                                  ? "linear-gradient(90deg, #22c55e 0%, #16a34a 50%, #15803d 100%)"
                                  : "#e5e7eb",
                              boxShadow:
                                progressPercentage > 0
                                  ? "0 0 10px rgba(34, 197, 94, 0.3)"
                                  : "none",
                              animation:
                                progressPercentage > 0
                                  ? "progressPulse 2s ease-in-out infinite alternate"
                                  : "none",
                            }}
                          ></div>
                        </div>
                      </div>
                      <div className="kpi-label">
                        {apiData?.latest_status == "ITNS" ? (
                          <>Distance Metrics ({progressPercentage.toFixed(0)}%)</>
                        ) : (
                          ""
                        )}
                      </div>
                      {/* <span className="tooltip-content">Total journey: 1450km completed</span> */}
                      <div className="tooltip-content tooltip-lg">
                        <div className="tooltip-title">Distance Metrics</div>

                        <div className="tooltip-row">
                          <span className="tooltip-key">Total:</span>
                          <span className="tooltip-val">
                            {totalDistanceKm} km
                          </span>
                        </div>
                        <div className="tooltip-row">
                          <span className="tooltip-key">Travelled:</span>
                          <span className="tooltip-val">
                            {travelledDistanceKm} km
                          </span>
                        </div>
                        <div className="tooltip-row">
                          <span className="tooltip-key">Remaining:</span>
                          <span className="tooltip-val">
                            {remainingDistanceKm} km
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* <div className="kpi-card on-time tooltip"> */}
                    {/* <div
                    className={`kpi-card on-time tooltip ${openTooltipId === "on-time" ? "tooltip-open" : ""}`}
                    onClick={() => handleKpiClick("on-time")}
                  >
                    <div className="kpi-icon-badge"><BadgeCheck className="kpi-icon" /></div>
                    <div className="kpi-value">{onTimePercentage.onTimePercentage}</div>
                    <div className="kpi-label">On-Time%</div>
                    <div className="tooltip-content tooltip-lg">

                      <div className="tooltip-title">On-Time%</div>

                      <div className="tooltip-row">
                        <span className="tooltip-key">On-time Prediction:</span>
                        <span className="tooltip-val">{onTimePercentage.onTimePercentage} %</span>
                      </div>
                      <div className="tooltip-row">
                        <span className="tooltip-key">SLA deadline:</span>
                        <span className="tooltip-val">{formatTimestamp(apiData?.delivery_date)}</span>
                      </div>
                      <div className="tooltip-row">
                        <span className="tooltip-key">Status:</span>
                        <span className="tooltip-val">{onTimePercentage.context}</span>
                      </div>
                    </div>
                  </div> */}

                    <div
                      className={`kpi-card stoppages tooltip ${openTooltipId === "halt-alerts" ? "tooltip-open" : ""
                        }`}
                      onClick={() => handleKpiClick("halt-alerts")}
                    >
                      <div className="kpi-icon-badge">
                        <PauseCircle className="kpi-icon" />
                      </div>
                      <div className="kpi-value">{totalStoppagesCount || 0}</div>
                      <div className="kpi-label">
                        Stoppage{totalStoppagesCount === 1 ? "" : "s"}{" "}
                        {apiData?.shipper?._id === "694b847f2a7c87efd3fe4f09" ? (
                          totalHaltMinutes >= 20 && <span> (&gt;20 min)</span>
                        ) : (
                          parseInt(totalHaltDurationText, 10) >= 9 && (
                            <span> (&gt;9 hrs)</span>
                          )
                        )}
                      </div>
                      {/* <span className="tooltip-content">3 extended stops during journey</span> */}
                      <div className="tooltip-content tooltip-lg">
                        <div className="tooltip-title">Halt Alerts</div>

                        <div className="tooltip-row">
                          <span className="tooltip-key">
                            Total Stoppage{totalStoppagesCount === 1 ? "" : "s"}:
                          </span>
                          <span className="tooltip-val">
                            {totalStoppagesCount}
                          </span>
                        </div>
                        <div className="tooltip-row">
                          <span className="tooltip-key">Duration:</span>
                          <span className="tooltip-val">
                            {totalHaltDurationText}
                          </span>
                        </div>
                        <div className="tooltip-row">
                          <span className="tooltip-key">Longest:</span>
                          <div className="tooltip-col">
                            {longestHaltData !== "N/A" ? (
                              <>
                                <span className="tooltip-val">
                                  {longestHaltData.duration}
                                </span>

                              </>
                            ) : (
                              <span className="tooltip-val">N/A</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* <div className="kpi-card deviations tooltip" onClick={() => handleKpiClick("route-deviations")}> */}
                    <div
                      className={`kpi-card deviations tooltip ${openTooltipId === "route-deviations" ? "tooltip-open" : ""
                        }`}
                      onClick={() => handleKpiClick("route-deviations")}
                    >
                      <div className="kpi-icon-badge">
                        <GitBranch className="kpi-icon" />
                      </div>
                      <div className="kpi-value">{deviationCount}</div>
                      <div className="kpi-label">
                        Route deviation{deviationCount === 1 ? "" : "s"}
                      </div>
                      <div className="tooltip-content tooltip-lg">
                        <div className="tooltip-title">Route Deviations</div>

                        <div className="tooltip-row">
                          <span className="tooltip-key">
                            Total deviation{deviationCount === 1 ? "" : "s"}:
                          </span>
                          <span className="tooltip-val">{deviationCount}</span>
                        </div>
                        <div className="tooltip-row">
                          <span className="tooltip-key">Distance off-route:</span>
                          <span className="tooltip-val">
                            {totalDeviationDistance.toFixed(1)} km
                          </span>
                        </div>
                      </div>
                      {/* <span className="tooltip-content">2 deviations from planned route</span> */}
                    </div>
                    {/* <div
                      className={`kpi-card halt-alert tooltip ${openTooltipId === "overspeed" ? "tooltip-open" : ""
                        }`}
                      onClick={() => handleKpiClick("overspeed")}
                    >
                      <div className="kpi-icon-badge">
                        <AlertOctagon className="kpi-icon" />
                      </div>
                      <div className="kpi-value">
                        {apiData?.trip_tracker?.no_of_overspeeding ?? 0}
                      </div>
                      <div className="kpi-label">Over Speed</div>
                      <div className="tooltip-content tooltip-lg">
                        <div className="tooltip-title">Speed Details</div>
                        <div className="tooltip-row">
                          <span className="tooltip-key">Avg. Journey Speed :</span>
                          <span className="tooltip-val">
                            {apiData?.trip_tracker?.avg_speed ?? 'N/A'} km/hr
                          </span>
                        </div>
                        <div className="tooltip-row">
                          <span className="tooltip-key">Over Speed :</span>
                          <span className="tooltip-val">
                            {apiData?.trip_tracker?.no_of_overspeeding ?? 0} times
                          </span>
                        </div>
                      </div>

                    </div> */}
                  </div>
                )}

                {apiData?.trip_tracker?.last_location_at && (
                  <div className="card mobile-only-card" style={{ background: "linear-gradient(135deg, #fefce8, #fef9c3)", border: "#fef08a" }}>
                    <div className="card-content">
                      <div className="current-location-header">
                        <div className="location-text">
                          <span className="label">Current Location:</span>{" "}
                          <span style={{ fontWeight: '600', marginLeft: '8px', color: "black" }}>
                            {apiData?.trip_tracker?.last_location_address?.startsWith("in ")
                              ? apiData.trip_tracker.last_location_address.substring(3)
                              : apiData?.trip_tracker?.last_location_address}
                          </span>
                        </div>

                        <div className="update-time">
                          <span className="update-label">Last Updated:</span>

                          <span className="date-time" style={{ fontWeight: '600', marginLeft: '8px' }}>
                            {new Date(apiData.trip_tracker.last_location_at).toLocaleDateString(
                              "en-GB",
                              { day: "2-digit", month: "short" }
                            )}, {new Date(apiData.trip_tracker.last_location_at).toLocaleTimeString(
                              "en-GB",
                              { hour: "2-digit", minute: "2-digit" }
                            )}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div
                  className={`card map-card ${collapsedSections.liveTracking ? "collapsed" : ""
                    }`}
                >
                  <div className="card-header">
                    <div className="card-title">
                      <MapPin className="card-icon" />
                      <span>Tracking</span>
                    </div>
                    <button
                      className="collapse-button"
                      onClick={() => toggleSection("liveTracking")}
                    >
                      {collapsedSections.liveTracking ? (
                        <ChevronDown className="collapse-icon" />
                      ) : (
                        <ChevronUp className="collapse-icon" />
                      )}
                    </button>
                  </div>
                  {!collapsedSections.liveTracking && (
                    <div className="card-content">
                      {/* <div className="map-buttons">
                    <button className="map-button active" onClick={() => setMapMode("map")}>
                      <Eye className="button-icon" />
                      Map View
                    </button>
                    <button className="map-button outline"onClick={() => setIsMapFull(true)}>
                      <Maximize className="button-icon" />
                      Full Screen Map
                    </button>
                  </div> */}
                      <div className="map-buttons">
                        <button
                          // The className still changes, making the button blue or white
                          className={`map-button ${mapMode === "map" ? "active" : "outline"
                            }`}
                          // The onClick handler still toggles the view
                          onClick={handleToggleMapView}
                        >
                          {/* HIGHLIGHT: The icon and text are now static and will not change */}
                          <Eye className="button-icon" />
                          Map View
                        </button>

                        {/* The Full Screen button remains the same */}
                        <button
                          className="map-button outline"
                          onClick={() => setIsMapFull(true)}
                        >
                          <Maximize className="button-icon" />
                          Full Screen Map
                        </button>

                        {/* <button
                          className={`map-button ${showInfoCards ? "active" : "outline"}`}
                          onClick={() => setShowInfoCards(!showInfoCards)}
                        >
                          {showInfoCards ? (
                            <Eye className="button-icon" />
                          ) : (
                            <EyeOff className="button-icon" />
                          )}
                          {showInfoCards ? "Hide Cards" : "Show Cards"}
                        </button> */}
                      </div>
                      {mapState.mode === "location" && (
                        <div className="map-filter-buttons">
                          <button
                            className="filter-button deviation"
                            onClick={() => openConfirm("deviation")}
                            disabled={deviationCount === 0}
                          >
                            <Navigation className="filter-icon" />
                            {deviationCount} deviations
                          </button>
                          <button
                            className="filter-button stoppage"
                            onClick={() => openConfirm("stoppage")}
                            disabled={totalStoppagesCount === 0}
                          >
                            <AlertTriangle className="filter-icon" />
                            {totalStoppagesCount} Stoppages
                          </button>
                        </div>
                      )}
                      {mapState.mode === "location" && (
                        <div className="current-location-box">
                          <div className="location-header">
                            <div className="location-status">
                              <div className="location-dot-active"></div>
                              <span>Current Location</span>
                            </div>
                            <span
                              className={`status-badge ${statusClass} tooltip`}
                            >
                              {shipmentStatus}
                            </span>
                          </div>

                          <div className="location-info">
                            <div className="location-address">
                              <MapPin className="location-icon" />
                              {/* Tata Steel Plant, Jamshedpur */}
                              {apiData?.trip_tracker?.last_location_address?.startsWith(
                                "in "
                              )
                                ? apiData.trip_tracker.last_location_address.substring(
                                  3
                                )
                                : apiData?.trip_tracker?.last_location_address}
                            </div>
                            {/* <div className="location-sub-address">Gate 3, Delivery Bay A-2</div> */}

                            <div className="location-update">
                              Last Update:{" "}
                              {formatEta(
                                apiData?.trip_tracker?.last_location_at
                              )}
                            </div>
                            {/*
                        Last Known Location:{" "}
  {apiData?.trip_tracker?.last_location_address?.startsWith("in ")
    ? apiData.trip_tracker.last_location_address.substring(3)
    : apiData?.trip_tracker?.last_location_address}</div>  */}
                            <div className="location-signal">
                              {/* <span className="signal-dot"></span>
                        GPS Signal: Strong */}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* // {mapMode === "map" && (
  //<div style={{ marginTop: "1rem" }}>
   // <InteractiveMap
     // showGPSRoute
     // showDeviations={showDeviationsOnMap}
      //showGeofence
      //isFullScreen={false}
      //onFullScreenToggle={() => setIsMapFull(true)}
    ///>
  //</div>
//)} */}
                      {mapState.mode === "map" && !isMapFull && (
                        <div
                          // style={{ marginTop: "1rem" }}
                          className="map-host"
                        >
                          <KeplerMap
                            showGPSRoute
                            showDeviations={showDeviationsOnMap}
                            setShowDeviations={() =>
                              setShowDeviationsOnMap((prev) => !prev)
                            }
                            showGeofence
                            isFullscreen={false}
                            isSatelliteView={isSatelliteViewLocal}
                            onToggleSatellite={handleToggleTheme}
                            onToggleFullscreen={() => setIsMapFull(true)}
                            unique_code={uniqueCode}
                            geoFenceData={apiData?.geo_fence}
                            tripTrackerMethods={
                              apiData?.trip_tracker?.methods || []
                            }
                            shipmentData={apiData}
                            isSupplier={isSupplierView}
                            hasGoEvent={hasGoEvent}
                            showInfoCards={showInfoCards}
                            setShowInfoCards={setShowInfoCards}
			    selectedHaltId={selectedHaltId}
                            onHaltSelected={setSelectedHaltId}
                          // optional callbacks if you want to control toggles from dashboard:
                          // onToggleGPSRoute={() => {/* set some local state if needed */}}
                          // onToggleDeviations={() => setShowDeviationsOnMap((s) => !s)}
                          // onToggleSatellite={() => setIsSatelliteViewLocal((s) => !s)}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
                {isSupplierView && (
                  <div className="card journey-progress-card">
                    <div className="card-header">
                      <div className="card-title">
                        <Ruler className="card-icon" />
                        <span>Journey Progress</span>
                      </div>
                    </div>
                    <div className="card-content" style={{ padding: "16px" }}>
                      <div className="kpi-distance-metrics" style={{ width: "100%" }}>
                        <div
                          className="distance-grid"
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr 1fr",
                            gap: "16px",
                            marginBottom: "16px",
                          }}
                        >
                          <div className="distance-item">
                            <div
                              className="distance-value"
                              style={{ fontSize: "18px", fontWeight: "bold" }}
                            >
                              {totalDistanceKm}
                            </div>
                            <div
                              className="distance-label"
                              style={{ fontSize: "12px", color: "#6b7280" }}
                            >
                              Total (km)
                            </div>
                          </div>
                          <div className="distance-item">
                            <div
                              className="distance-value traveled"
                              style={{
                                fontSize: "18px",
                                fontWeight: "bold",
                                color: "#16a34a",
                              }}
                            >
                              {travelledDistanceKm}
                            </div>
                            <div
                              className="distance-label"
                              style={{ fontSize: "12px", color: "#6b7280" }}
                            >
                              Travelled (km)
                            </div>
                          </div>
                          <div className="distance-item">
                            <div
                              className="distance-value remaining"
                              style={{
                                fontSize: "18px",
                                fontWeight: "bold",
                                color: "#ef4444",
                              }}
                            >
                              {remainingDistanceKm}
                            </div>
                            <div
                              className="distance-label"
                              style={{ fontSize: "12px", color: "#6b7280" }}
                            >
                              Remaining (km)
                            </div>
                          </div>
                        </div>
                        <div className="progress-bar" style={{ height: "8px" }}>
                          <div
                            className="progress-bar-fill"
                            style={{
                              width: `${Math.min(progressPercentage, 100)}%`,
                              height: "100%",
                              background:
                                "linear-gradient(90deg, #22c55e 0%, #16a34a 100%)",
                            }}
                          ></div>
                        </div>
                        <div
                          className="progress-text"
                          style={{
                            fontSize: "12px",
                            color: "#6b7280",
                            marginTop: "8px",
                            textAlign: "center",
                          }}
                        >
                          {progressPercentage.toFixed(1)}% Completed
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* <div className="card ad-card">
              <div className="ad-content">
                <div className="ad-header">
                  <div className="ad-icon-wrapper">
                    <Building2 className="ad-icon" />
                  </div>
                  <span>Sponsored</span>
                </div>
                <h3 className="ad-title">Optimize Your Fleet with TruckMax Pro</h3>
                <p className="ad-text">
                  Advanced route optimization, real-time fuel monitoring, and predictive maintenance alerts.
                </p>
                <button className="ad-button">Learn More</button>
              </div>
            </div> */}
              </div>

              {/* Right Sidebar */}
              <div className="sidebar-right">
                {/* Device Tracking Status - Hidden for now */}
                {false && (
                  <div className="card">
                    <div className="card-header">
                      <div className="card-title">
                        <Radio className="card-icon" />
                        <span>Device Tracking Status</span>
                      </div>
                      <button
                        className="collapse-button"
                        onClick={() => toggleSection("tracking")}
                      >
                        {collapsedSections.tracking ? (
                          <ChevronDown className="collapse-icon" />
                        ) : (
                          <ChevronUp className="collapse-icon" />
                        )}
                      </button>
                    </div>
                    {!collapsedSections.tracking && (
                      <div className="card-content tracking-status-grid">
                        {apiData?.trip_tracker?.methods?.includes("GPS") && (
                          <div className="tracking-status-item gps">
                            <div className="tracking-status-header">
                              <div className="icon-wrapper">
                                <Satellite
                                  style={{ width: "12px", height: "12px" }}
                                />
                              </div>
                              <div>
                                <h3 style={{ fontSize: "12px", margin: 0 }}>
                                  GPS
                                </h3>
                                <p style={{ fontSize: "12px", margin: 0 }}>
                                  Tracking
                                </p>
                              </div>
                              <span className="status-pill gps-pill ">
                                Active
                              </span>
                              {/* <span className="status-badge active">Active</span> */}
                            </div>
                            <div className="tracking-details padded">
                              <div className="tracking-detail-row">
                                <span>Last Update:</span>
                                <span>2 min ago</span>
                              </div>
                              <div className="tracking-detail-row">
                                <span>Accuracy:</span>
                                <span>±3 meters</span>
                              </div>
                              <div className="tracking-detail-row">
                                <span>Uptime Duration:</span>
                                <span>47h 32m</span>
                              </div>
                              <div className="tracking-detail-row">
                                <span>Uptime Reliability:</span>
                                <span>98.5%</span>
                              </div>
                            </div>
                          </div>
                        )}
                        {apiData?.trip_tracker?.methods?.includes("SIM") && (
                          <div className="tracking-status-item sim">
                            <div className="tracking-status-header">
                              <div className="icon-wrapper">
                                <svg
                                  className="icon"
                                  fill="currentColor"
                                  viewBox="0 0 20 20"
                                >
                                  <path d="M2 3a1 1 0 011-1h2.153a1 1 0 01.986.836l.74 4.435a1 1 0 01-.54 1.06l-1.548.773a11.037 11.037 0 006.105 6.105l.774-1.548a1 1 0 011.059-.54l4.435.74a1 1 0 01.836.986V17a1 1 0 01-1 1h-2C7.82 18 2 12.18 2 5V3z" />
                                </svg>
                                {/* <Satellite style={{ width: "12px", height: "12px" }} /> */}
                              </div>
                              <div>
                                <h3 style={{ fontSize: "12px", margin: 0 }}>
                                  SIM
                                </h3>
                                <p style={{ fontSize: "12px", margin: 0 }}>
                                  Tracking
                                </p>
                              </div>
                              <span className="status-pill sim-pill ">
                                Active
                              </span>
                              {/* <span className="status-badge active">Active</span> */}
                            </div>
                            <div className="tracking-details padded">
                              <div className="tracking-detail-row">
                                <span>Last Update:</span>
                                <span>2 min ago</span>
                              </div>

                              <div className="tracking-detail-row">
                                <span>Uptime Duration:</span>
                                <span>47h 32m</span>
                              </div>
                              <div className="tracking-detail-row">
                                <span>Uptime Reliability:</span>
                                <span>98.5%</span>
                              </div>
                            </div>
                          </div>
                        )}
                        {apiData?.trip_tracker?.methods?.includes("APP") && (
                          <div className="tracking-status-item app">
                            <div className="tracking-status-header">
                              <div className="icon-wrapper">
                                <Smartphone
                                  style={{ width: "12px", height: "12px" }}
                                />
                              </div>
                              <div>
                                <h3 style={{ fontSize: "12px", margin: 0 }}>
                                  APP
                                </h3>
                                <p style={{ fontSize: "12px", margin: 0 }}>
                                  Tracking
                                </p>
                              </div>
                              <span className="status-pill app-pill ">
                                Active
                              </span>
                              {/* <span className="status-badge active">Active</span> */}
                            </div>
                            <div className="tracking-details padded">
                              <div className="tracking-detail-row">
                                <span>Last Update:</span>
                                <span>2 min ago</span>
                              </div>
                              <div className="tracking-detail-row">
                                <span>Accuracy:</span>
                                <span>±3 meters</span>
                              </div>
                              <div className="tracking-detail-row">
                                <span>Uptime Duration:</span>
                                <span>47h 32m</span>
                              </div>
                              <div className="tracking-detail-row">
                                <span>Uptime Reliability:</span>
                                <span>98.5%</span>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="tracking-status-item fastag">
                          <div className="tracking-status-header">
                            <div className="icon-wrapper">
                              <Smartphone
                                style={{ width: "16px", height: "16px" }}
                              />
                            </div>
                            <div>
                              <h4
                                style={{
                                  fontSize: "12px",
                                  margin: 0,
                                  color: "blue",
                                }}
                              >
                                FASTag
                              </h4>
                              <p style={{ fontSize: "12px", margin: 0 }}>
                                Tracking
                              </p>
                            </div>
                            <span className="status-pill fastag-pill ">
                              Active
                            </span>
                            {/* <span className="status-badge active">Active</span> */}
                          </div>
                          <div className="tracking-details  padded">
                            <div className="tracking-detail-row">
                              <span>Last Update:</span>
                              <span>5 min ago</span>
                            </div>
                            <div className="tracking-detail-row">
                              <span>Accuracy:</span>
                              <span>±5 meters</span>
                            </div>
                            <div className="tracking-detail-row">
                              <span>Uptime Duration:</span>
                              <span>47h 45m</span>
                            </div>
                            <div className="tracking-detail-row">
                              <span>Uptime Reliability:</span>
                              <span>99.2%</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className={`card timeline-card ${isTimelineDocked ? "collapsed-sidebar" : ""}`}>
                  <div className="card-header timeline-header">
                    {!isTimelineDocked && (
                      <div className="tab-container horizontal-tabs">
                        <button
                          className={`tab-button ${activeTimelineTab === "timeline" ? "active" : ""}`}
                          onClick={() => setActiveTimelineTab("timeline")}
                        >
                          <Clock className="tab-icon" />
                          <span>Timeline</span>
                        </button>

                        <button
                          className={`tab-button ${activeTimelineTab === "tollHistory" ? "active" : ""}`}
                          onClick={() => setActiveTimelineTab("tollHistory")}
                        >
                          <CreditCard className="tab-icon" />
                          <span>Toll History</span>
                        </button>

                        {apiData?.trip_tracker?.methods?.includes("SIM") && (
                          <button
                            className={`tab-button ${activeTimelineTab === "simHistory" ? "active" : ""}`}
                            onClick={() => setActiveTimelineTab("simHistory")}
                          >
                            <Smartphone className="tab-icon" />
                            <span>SIM History</span>
                          </button>
                        )}
                        {!isSupplierView && (
                          <button
                            className={`tab-button ${activeTimelineTab === "documents" ? "active" : ""}`}
                            onClick={() => setActiveTimelineTab("documents")}
                          >
                            <FileText className="tab-icon" />
                            <span>ePOD</span>
                          </button>
                        )}
                      </div>
                    )}
                    {/* Toggle button to switch states */}
                    <button
                      className="collapse-button"
                      onClick={() => {
                        const newState = !isTimelineDocked;
                        setIsTimelineDocked(newState);
                        setTimeout(() => window.dispatchEvent(new Event('resize')), 400);
                      }}
                    >
                      {isTimelineDocked ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
                    </button>
                  </div>

                  {/* DYNAMIC CONTENT: Vertical Bar when docked, Tabs/Timeline when open */}
                  {isTimelineDocked ? (
                    <div className="vertical-tab-bar">
                      <div
                        className={`vertical-label ${activeTimelineTab === "timeline" ? "active" : ""}`}
                        onClick={() => {
                          setActiveTimelineTab("timeline");
                          setIsTimelineDocked(false);
                          setTimeout(() => window.dispatchEvent(new Event('resize')), 400);
                        }}
                      >
                        <Clock size={14} className="vertical-icon" />
                        <span>Timeline</span>
                      </div>
                      <div
                        className={`vertical-label ${activeTimelineTab === "tollHistory" ? "active" : ""}`}
                        onClick={() => {
                          setActiveTimelineTab("tollHistory");
                          setIsTimelineDocked(false);
                          setTimeout(() => window.dispatchEvent(new Event('resize')), 400);
                        }}
                      >
                        <CreditCard size={14} className="vertical-icon" />
                        <span>Toll History</span>
                      </div>
                      {apiData?.trip_tracker?.methods?.includes("SIM") && (
                        <div
                          className={`vertical-label ${activeTimelineTab === "simHistory" ? "active" : ""}`}
                          onClick={() => {
                            setActiveTimelineTab("simHistory");
                            setIsTimelineDocked(false);
                            setTimeout(() => window.dispatchEvent(new Event('resize')), 400);
                          }}
                        >
                          <Smartphone size={14} className="vertical-icon" />
                          <span>SIM History</span>
                        </div>
                      )}
                      {!isSupplierView && (
                        <div
                          className={`vertical-label ${activeTimelineTab === "documents" ? "active" : ""}`}
                          onClick={() => {
                            setActiveTimelineTab("documents");
                            setIsTimelineDocked(false);
                            setTimeout(() => window.dispatchEvent(new Event('resize')), 400);
                          }}
                        >
                          <FileText size={14} className="vertical-icon" />
                          <span>ePOD</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="card-content timeline-content">
                      {/* Conditional Content Sections (Timeline, Tolls, SIM, Docs) */}
                      <div className="scrollable-container">
                        {activeTimelineTab === "timeline" && (
                          <div className="timeline-section scrollable-container">
                            {apiData?.trip_tracker?.last_location_at && (
                              <div className="current-location-header">
                                <div className="location-text">
                                  <span className="label">Current Location:</span>{" "}
                                  <span style={{ fontWeight: '600', marginLeft: '8px' }}>
                                    {apiData.trip_tracker.last_location_address}
                                  </span>
                                </div>

                                <div className="update-time">
                                  <span className="update-label">Last Updated:</span>



                                  <span className="date-time" style={{ fontWeight: '600', marginLeft: '8px' }}>
                                    {new Date(apiData.trip_tracker.last_location_at).toLocaleDateString(
                                      "en-GB",
                                      { day: "2-digit", month: "short" }
                                    )}, {new Date(apiData.trip_tracker.last_location_at).toLocaleTimeString(
                                      "en-GB",
                                      { hour: "2-digit", minute: "2-digit" }
                                    )}
                                  </span>
                                </div>
                              </div>
                            )}

                            {timelineData && timelineData.length > 0 ? (
                              timelineData.map((event: any, index: number) => (
                                <div key={index} className="timeline-item">
                                  <div className="timeline-icon-container">
                                    {/* <div className="timeline-icon-wrapper"> */}
                                    {/* <Mapmark className="timeline-icon" /> */}
                                    <Image
                                      src="/mapMarker.svg"
                                      alt=""
                                      width={20}
                                      height={20}
                                    />
                                  </div>
                                  <div className="timeline-details">
                                    <div className="timeline-time-row">
                                      <span className="timeline-time">
                                        {new Date(
                                          event.created_at
                                        ).toLocaleTimeString("en-GB", {
                                          hour: "2-digit",
                                          minute: "2-digit",
                                        })}
                                      </span>
                                      {/* <div className="timeline-dot"></div> */}
                                      <div className="timeline-date">
                                        {new Date(
                                          event.created_at
                                        ).toLocaleDateString("en-GB", {
                                          day: "2-digit",
                                          month: "short",
                                          year: "numeric",
                                        })}
                                      </div>
                                    </div>
                                    <div className="timeline-event">
                                      {renderEventComments(event.comments, event.halt_id)}
                                    </div>
                                  </div>
                                </div>
                              ))
                            ) : (
                              <div className="no-data-message">
                                No timeline events available.
                              </div>
                            )}
                          </div>
                        )}

                        {activeTimelineTab === "tollHistory" && (
                          <div className="toll-history-section scrollable-container">
                            {tollHistoryData && tollHistoryData.length > 0 ? (
                              tollHistoryData.map((toll: any, index: number) => (
                                <div key={index} className="toll-history-item">
                                  <div className="toll-date">
                                    <div style={{ fontSize: '12px', fontWeight: 'bold', whiteSpace: 'nowrap' }}>
                                      {new Intl.DateTimeFormat("en-GB", {
                                        day: "2-digit",
                                        month: "2-digit",
                                        year: "numeric",
                                        timeZone: "Asia/Kolkata",
                                      }).format(new Date(toll?.time_stamp))}
                                    </div>
                                    <div style={{ fontSize: '11px', color: '#64748b', whiteSpace: 'nowrap' }}>
                                      {new Intl.DateTimeFormat("en-GB", {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                        hour12: false,
                                        timeZone: "Asia/Kolkata",
                                      }).format(new Date(toll?.time_stamp))}
                                    </div>
                                  </div>
                                  <div className="toll-icon-container">
                                    <Image
                                      src="/toll_gate_icon_passed.svg"
                                      alt=""
                                      width={28}
                                      height={28}
                                    />
                                    {/* <img src={TollGateIcon} className="toll-icon" alt="Toll Gate" /> */}
                                    {/* <Building2 className="toll-icon" /> */}
                                    {/* </div> */}
                                    {index < tollHistoryData.length - 1 && (
                                      <div className="toll-line"></div>
                                    )}
                                  </div>
                                  <div
                                    className="toll-name tooltip-ellipsis"
                                    data-title={toll?.tollPlazaName}
                                  >
                                    {toll?.tollPlazaName || "N/A"}
                                  </div>
                                </div>
                              ))
                            ) : (
                              <div className="no-data-message">
                                No toll history available.
                              </div>
                            )}
                          </div>
                        )}

                        {activeTimelineTab === "simHistory" && (
                          <div className="toll-history-section scrollable-container">
                            {simHistoryData && simHistoryData.length > 0 ? (
                              simHistoryData.map((trail: any, index: number) => (
                                <div key={index} className="toll-history-item">
                                  <div className="toll-date">
                                    <div>
                                      {new Date(
                                        trail?.timestamp
                                      ).toLocaleDateString()}
                                    </div>
                                    <div className="toll-time">
                                      {new Date(
                                        trail?.timestamp
                                      ).toLocaleTimeString()}
                                    </div>
                                  </div>
                                  <div className="toll-icon-container">
                                    <div style={{
                                      width: 28,
                                      height: 28,
                                      background: '#f3f4f6',
                                      borderRadius: '50%',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center'
                                    }}>
                                      <Smartphone size={16} className="text-gray-600" />
                                    </div>

                                    {index < simHistoryData.length - 1 && (
                                      <div className="toll-line"></div>
                                    )}
                                  </div>
                                  <div className="toll-info" style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, marginLeft: '12px' }}>

                                    <div
                                      className="toll-name"
                                      style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'default' }}
                                      onMouseEnter={(e) => {
                                        const address = trail?.details?.address || trail?.event;
                                        if (!address) return;
                                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                        const isRightSide = rect.left > window.innerWidth / 2;
                                        setCustomTooltip({
                                          x: isRightSide ? rect.right : rect.left,
                                          y: rect.bottom + 6,
                                          text: address,
                                          align: isRightSide ? "right" : "left",
                                        });
                                      }}
                                      onMouseLeave={() => setCustomTooltip(null)}
                                    >
                                      {trail?.details?.address || trail?.event || "N/A"}
                                    </div>
                                    {trail?.details?.milestone && (
                                      <div style={{ fontSize: '11px', color: '#6b7280' }}>
                                        {trail.details.milestone.replace(/_/g, ' ')}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ))
                            ) : (
                              <div className="no-data-message">
                                No SIM history data available.
                              </div>
                            )}
                          </div>
                        )}

                        {activeTimelineTab === "documents" && (
                          <div className="documents-grid scrollable-container">
                            {/* HIGHLIGHT: Replaced static button with a dynamic map */}
                            {epodLinks && epodLinks.length > 0 ? (
                              epodLinks.map((url, index) => (
                                <button
                                  key={index}
                                  className="doc-tile"
                                  onClick={() => {
                                    setIsPdfLoading(true);
                                    setDocModal({
                                      open: true,
                                      doc: {
                                        id: `epod${index + 1}`,
                                        name: `ePOD Document ${index + 1}`,
                                        url: url,
                                      },
                                    });
                                  }}
                                >
                                  <span className="doc-name">
                                    <span className="doc-flex">
                                      <FileText className="doc-icon" />
                                      <span>ePOD {index + 1}</span>
                                    </span>
                                  </span>
                                </button>
                              ))
                            ) : (
                              <div className="no-data-message">
                                No ePODs available.
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Removed redundant side panel overlay as expansion is now inline */}

          {/* Floating Tooltip Portal */}
          {
            customTooltip && (
              <div
                style={{
                  position: "fixed",
                  top: customTooltip.y,
                  left: customTooltip.x,
                  transform: customTooltip.align === "right" ? "translateX(-100%)" : "translateX(0)",
                  backgroundColor: "#1e293b",
                  color: "white",
                  padding: "8px 12px",
                  borderRadius: "6px",
                  fontSize: "0.75rem",
                  fontWeight: 500,
                  zIndex: 99999,
                  maxWidth: "300px",
                  width: "max-content",
                  whiteSpace: "normal",
                  wordWrap: "break-word",
                  pointerEvents: "none",
                  boxShadow:
                    "0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)",
                }}
              >
                {customTooltip.text}
                {/* Beak/Arrow - adjusted logic */}
                <div
                  style={{
                    position: "absolute",
                    top: "-4px",
                    left: customTooltip.align === "right" ? "auto" : "20px",
                    right: customTooltip.align === "right" ? "20px" : "auto",
                    width: "8px",
                    height: "8px",
                    backgroundColor: "#1e293b",
                    transform: "rotate(45deg)",
                  }}
                />
              </div>
            )
          }

          <div className="mobile-only-help">
            <HelpModal shipmentId="UHR0002-8" driverPhone="8660578908">
              <button className="help-fab-button">
                <MessageCircle className="help-fab-icon" />
              </button>
            </HelpModal>
          </div>
        </>
      )
      }
    </div >
  );
}

export default TripTrackingDashboard;
