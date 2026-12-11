export const categories = [
  { id: "roads", label: "Roads & potholes", icon: "Construction" },
  { id: "sanitation", label: "Garbage & sanitation", icon: "Trash2" },
  { id: "streetlights", label: "Streetlights", icon: "Lightbulb" },
  { id: "water", label: "Water & leakage", icon: "Droplets" },
  { id: "drainage", label: "Drainage", icon: "Waves" },
  { id: "public-space", label: "Public infrastructure", icon: "Building2" }
];

export const departments = [
  { id: "roads", name: "Road Maintenance" },
  { id: "sanitation", name: "Sanitation" },
  { id: "electrical", name: "Electrical Services" },
  { id: "water", name: "Water & Drainage" },
  { id: "public-works", name: "Public Works" }
];

const now = Date.now();
export const seedIssues = [
  {
    id: "CP-1048", title: "Deep pothole near the school crossing",
    description: "A deep pothole has formed near the pedestrian crossing. Two-wheelers are swerving into traffic to avoid it.",
    category: "roads", severity: 5, safetyRisk: 5, affectedLevel: 4,
    lat: 17.3855, lng: 78.4867, area: "Central District",
    status: "in_progress", priorityScore: 4.7, supportCount: 18,
    reporterId: "citizen", reporterName: "Aarav M.", department: "Road Maintenance",
    createdAt: now - 1000 * 60 * 60 * 48, updatedAt: now - 1000 * 60 * 60 * 3,
    photo: "", verificationStatus: "not_started", updates: [
      { status: "submitted", message: "Issue reported by a resident.", at: now - 1000 * 60 * 60 * 48 },
      { status: "under_review", message: "Report reviewed and confirmed.", at: now - 1000 * 60 * 60 * 40 },
      { status: "assigned", message: "Assigned to Road Maintenance.", at: now - 1000 * 60 * 60 * 30 },
      { status: "in_progress", message: "Repair crew scheduled. Work has started.", at: now - 1000 * 60 * 60 * 3 }
    ]
  },
  {
    id: "CP-1047", title: "Overflowing public waste bin",
    description: "The bin beside the bus stop has been overflowing since yesterday. Waste is spreading onto the footpath.",
    category: "sanitation", severity: 3, safetyRisk: 2, affectedLevel: 4,
    lat: 17.389, lng: 78.481, area: "Market Road",
    status: "submitted", priorityScore: 3.1, supportCount: 11,
    reporterId: "citizen2", reporterName: "Meera K.", department: "Sanitation",
    createdAt: now - 1000 * 60 * 60 * 20, updatedAt: now - 1000 * 60 * 60 * 20,
    photo: "", verificationStatus: "not_started", updates: [
      { status: "submitted", message: "Issue reported by a resident.", at: now - 1000 * 60 * 60 * 20 }
    ]
  },
  {
    id: "CP-1046", title: "Streetlight not working",
    description: "The streetlight at the corner has not been working for three nights.",
    category: "streetlights", severity: 3, safetyRisk: 4, affectedLevel: 3,
    lat: 17.381, lng: 78.491, area: "Lake View Colony",
    status: "awaiting_verification", priorityScore: 3.7, supportCount: 7,
    reporterId: "citizen", reporterName: "Aarav M.", department: "Electrical Services",
    createdAt: now - 1000 * 60 * 60 * 24 * 4, updatedAt: now - 1000 * 60 * 60 * 5,
    photo: "", afterPhoto: "", verificationStatus: "pending", reporterId: "citizen",
    updates: [
      { status: "submitted", message: "Issue reported by a resident.", at: now - 1000 * 60 * 60 * 24 * 4 },
      { status: "in_progress", message: "Electrical team replaced the faulty fitting.", at: now - 1000 * 60 * 60 * 8 },
      { status: "awaiting_verification", message: "Repair evidence uploaded. Waiting for citizen verification.", at: now - 1000 * 60 * 60 * 5 }
    ]
  },
  {
    id: "CP-1045", title: "Water leaking onto the footpath",
    description: "A continuous leak is making the footpath slippery and wasting water.",
    category: "water", severity: 4, safetyRisk: 4, affectedLevel: 3,
    lat: 17.377, lng: 78.478, area: "Station Road",
    status: "verified_resolved", priorityScore: 4.1, supportCount: 14,
    reporterId: "citizen3", reporterName: "Rohan P.", department: "Water & Drainage",
    createdAt: now - 1000 * 60 * 60 * 24 * 7, updatedAt: now - 1000 * 60 * 60 * 24,
    photo: "", afterPhoto: "", verificationStatus: "verified", verifiedAt: now - 1000 * 60 * 60 * 24,
    updates: [
      { status: "submitted", message: "Issue reported by a resident.", at: now - 1000 * 60 * 60 * 24 * 7 },
      { status: "in_progress", message: "Repair completed by maintenance team.", at: now - 1000 * 60 * 60 * 24 * 2 },
      { status: "verified_resolved", message: "Citizen confirmed the repair.", at: now - 1000 * 60 * 60 * 24 }
    ]
  }
];