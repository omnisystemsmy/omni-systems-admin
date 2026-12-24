-- Industry plans, 2026-12-24 (owner): three recommended plans per industry (Recommended Industry Plans & Bundle
-- Pricing v3), shown on each industry page with a "From RM" price for the baseline scope (decision D06-R).
-- Editable in the admin: Website -> Industries -> Plans. The tier is the position (1 Foundation, 2 Growth, 3 Operations).
-- "from" is the starting price in RM; null shows "Assessed after consultation" (Healthcare Plan 3).
-- Fills only industries whose plans are still empty; nothing else changes. Safe to run more than once.
-- From the website's data/industry-plans.ts.

begin;

alter table public.web_industries add column if not exists plans jsonb not null default '[]'::jsonb;

update public.web_industries set plans = $plans$[
  {
    "name": "Retail Foundation",
    "from": 13500,
    "best_for": "One shop, a small retailer or an early-stage seller that needs reliable counter sales, product records and stock visibility.",
    "promise": "The owner sees sales and stock in one place instead of a cash book, a spreadsheet and a manual count.",
    "included": [
      "COM-09",
      "ENT-08",
      "COM-18",
      "Basic sales and stock reports"
    ],
    "not_included": [
      "Online shop or marketplace connection",
      "Multi-branch transfers",
      "Customer-specific wholesale price lists",
      "Payment gateway fees or POS hardware"
    ],
    "provides": [
      "Product and SKU records",
      "Product categories and basic variants where agreed",
      "Stock in, stock out and stock adjustment records",
      "Low-stock visibility or reorder levels where agreed",
      "Counter sales workflow",
      "Receipt or transaction record setup where supported by the approved scope",
      "End-of-day or shift sales summary",
      "Basic admin, cashier and stock roles",
      "One location structure",
      "One agreed sales report and one stock report",
      "Basic responsive admin interface",
      "Testing, deployment and handover notes"
    ],
    "upgrade": "Move to Multi-Channel Growth when the business sells through several channels or needs online orders, channel-specific prices or customer follow-up."
  },
  {
    "name": "Multi-Channel Growth",
    "from": 23500,
    "best_for": "Retailers, wholesalers and online sellers selling through a shop, WhatsApp, a marketplace or their own online shop, and struggling to keep orders, prices and stock aligned.",
    "promise": "One source for products, prices, orders and stock, instead of updating each channel separately.",
    "included": [
      "COM-09",
      "ENT-08",
      "COM-06",
      "COM-14",
      "COM-18",
      "COM-01",
      "ENT-02"
    ],
    "not_included": [
      "Unlimited marketplaces or sales channels",
      "Marketplace listing fees and platform subscriptions",
      "Complex shipping rules",
      "Payment provider fees"
    ],
    "provides": [
      "Product, SKU, variant and category records",
      "One approved product catalogue as the source of product information",
      "Channel-specific price or product rules where agreed",
      "Online shop front with product browsing and order enquiry or purchase flow as scoped",
      "Order records with status from received to completed",
      "Payment, packing, delivery and return status fields where agreed",
      "POS connected to the shared product and stock records where technically suitable",
      "Stock movement and low-stock records",
      "Customer and wholesale buyer records",
      "Lead or enquiry follow-up stages",
      "Admin, sales, stock and customer roles",
      "Up to three agreed sales or operations reports",
      "One standard integration assessment",
      "Testing across the approved channel and device scope"
    ],
    "upgrade": "Move to Retail Operations when there are several branches, warehouse transfers, larger teams or more complex wholesale pricing."
  },
  {
    "name": "Retail Operations",
    "from": 33000,
    "best_for": "Established retailers, wholesalers and multi-branch businesses that need one operational view across branches, channels, stock, sales and customer groups.",
    "promise": "Management compares branches, channels, products and stock movements without waiting for each team to assemble figures.",
    "included": [
      "SPE-08",
      "COM-09",
      "ENT-08",
      "COM-06",
      "COM-14",
      "COM-18",
      "ENT-02",
      "DAT-12"
    ],
    "not_included": [
      "Full ERP replacement",
      "Unlimited branches or users",
      "Complex accounting consolidation",
      "Warehouse hardware or barcode equipment"
    ],
    "provides": [
      "Branch and outlet records",
      "Branch-level products and stock",
      "Stock transfer request and approval flow where agreed",
      "Stock count and adjustment records",
      "POS sales by branch",
      "Order status across approved channels",
      "Customer-group price lists for wholesale where agreed",
      "Product approval and catalogue status",
      "Customer, lead and account records",
      "Branch, channel, product and sales reports",
      "Role-based access for owner, branch manager, cashier, warehouse and sales users",
      "Up to two integration assessments",
      "Data migration assessment and import templates",
      "Operational documentation and user handover"
    ]
  }
]$plans$::jsonb
where slug = 'retail' and plans = '[]'::jsonb;

update public.web_industries set plans = $plans$[
  {
    "name": "Outlet Starter",
    "from": 12000,
    "best_for": "One café, restaurant or food outlet that wants clearer control over orders, counter sales, the menu and ingredient stock.",
    "promise": "Orders, sales and ingredients are easy to review without paper notes or manual end-of-day totals.",
    "included": [
      "SPE-17",
      "COM-09",
      "Ingredient stock control",
      "Basic sales and stock reports"
    ],
    "not_included": [
      "Online booking",
      "Delivery-platform connection",
      "Loyalty or membership programme",
      "Multi-outlet management"
    ],
    "provides": [
      "Menu and item records",
      "Counter order and sales workflow",
      "Receipt or transaction records where supported by the approved scope",
      "Shift closing and daily sales summary",
      "Ingredient and supply records",
      "Stock in, stock out and adjustment records",
      "Low-stock visibility or reorder levels where agreed",
      "Basic menu availability status",
      "Admin, cashier and stock roles",
      "One outlet structure",
      "Basic sales and ingredient reports",
      "Testing, deployment and handover notes"
    ],
    "upgrade": "Move to Service & Customer Growth when bookings, delivery, repeat customers or customer follow-up become the next bottleneck."
  },
  {
    "name": "Service & Customer Growth",
    "from": 21000,
    "best_for": "Restaurants, cafés and food businesses that need to connect bookings, customers, delivery and repeat-customer activity around the outlet.",
    "promise": "The business manages more of the customer journey, from booking or order through delivery and repeat visits.",
    "included": [
      "SPE-17",
      "COM-09",
      "COM-10",
      "COM-12",
      "COM-15",
      "ENT-02",
      "Ingredient stock control"
    ],
    "not_included": [
      "Full recipe and food-cost engine",
      "Multiple central kitchens",
      "Unlimited delivery platforms",
      "Catering event workflow"
    ],
    "provides": [
      "Everything in Outlet Starter",
      "Table or service booking records",
      "Availability, confirmation and reminder workflow where agreed",
      "Customer profiles and visit or order history where appropriate",
      "Loyalty points, reward rules or vouchers based on agreed rules",
      "Delivery job records and fulfilment status",
      "Customer, order and delivery status fields",
      "Admin, outlet, cashier, customer and fulfilment roles",
      "Up to three operational reports",
      "One approved messaging or delivery integration assessment",
      "Testing across agreed counter, admin and customer flows",
      "User handover and basic operating notes"
    ],
    "upgrade": "Move to F&B Operations when the business has multiple outlets, a central kitchen, catering jobs or detailed food-cost needs."
  },
  {
    "name": "F&B Operations",
    "from": 32000,
    "best_for": "Multi-outlet restaurants, central kitchens, catering operators or growing F&B businesses that need one view across service, ingredients, delivery, events and reporting.",
    "promise": "Management sees sales, ingredients, service, events and performance together, instead of collecting numbers from each outlet afterwards.",
    "included": [
      "SPE-17",
      "COM-09",
      "Ingredient stock control",
      "Recipe and food-cost workflow",
      "COM-10",
      "COM-12",
      "SPE-19",
      "COM-15",
      "DAT-12"
    ],
    "not_included": [
      "Kitchen display hardware",
      "Live delivery map or rider fleet system",
      "Unlimited outlets",
      "Third-party delivery fees"
    ],
    "provides": [
      "Outlet, kitchen and event records",
      "Menu, recipe and ingredient relationship where agreed",
      "Food-cost calculation rules based on approved recipe and price data",
      "Ingredient usage and wastage fields",
      "POS sales by outlet",
      "Booking and customer flow",
      "Delivery or fulfilment job status",
      "Catering enquiry, event date, menu, quantity and fulfilment records",
      "Loyalty or customer records where agreed",
      "Outlet, menu, ingredient, food-cost, wastage and event reports",
      "Role-based access for owner, outlet, kitchen, cashier, stock and event users",
      "Up to two integration assessments",
      "Data import assessment and operational documentation"
    ]
  }
]$plans$::jsonb
where slug = 'food-beverage' and plans = '[]'::jsonb;

update public.web_industries set plans = $plans$[
  {
    "name": "Practice Foundation",
    "from": 14500,
    "best_for": "Small law, accounting, architecture, consulting or professional firms that need a clearer online presence, lead follow-up, documents and billing.",
    "promise": "Prospects understand the firm more easily, enquiries are less likely to be lost, and billing is easier to follow.",
    "included": [
      "BW-00",
      "ENT-02",
      "FIN-07",
      "AUT-18"
    ],
    "not_included": [
      "Legal or accounting content production",
      "Full accounting system replacement",
      "Secure client portal",
      "Matter or project management"
    ],
    "provides": [
      "Public business website with agreed service or practice-area pages",
      "Team, credential and contact information structure",
      "Enquiry form and enquiry routing",
      "Lead and client records",
      "Pipeline stages and follow-up reminders",
      "Basic invoice and payment status records",
      "Agreed non-complex document templates",
      "Admin, sales and billing roles",
      "One standard lead report and one billing report",
      "Responsive website implementation",
      "Testing, deployment and handover"
    ],
    "upgrade": "Move to Client Work Management when the firm needs visibility across engagements, timesheets, projects, approvals and work-in-progress."
  },
  {
    "name": "Client Work Management",
    "from": 23500,
    "best_for": "Professional firms with several engagements, deadlines, team members and billable work that need control once a lead becomes a client.",
    "promise": "Partners and managers see client work, deadlines, effort, fees and next actions without asking each team member for an update.",
    "included": [
      "SPE-20",
      "ENT-02",
      "ENT-11",
      "FIN-07",
      "AUT-18",
      "AUT-03",
      "DAT-12"
    ],
    "not_included": [
      "Secure client file portal",
      "Full accounting replacement",
      "Legal practice-specific matter workflow",
      "Complex profitability calculations"
    ],
    "provides": [
      "Everything in Practice Foundation, excluding duplicate website work where unchanged",
      "Client engagement records",
      "Work-in-progress and engagement status",
      "Timesheet or effort records where agreed",
      "Project tasks, milestones and deadlines",
      "Fee, cost and billing fields",
      "Proposal and client pipeline stages",
      "Document templates and generation rules",
      "Review or approval workflow",
      "Up to three management reports",
      "Role-based access for owner, manager, professional and admin users",
      "One standard integration assessment",
      "Testing, user review and handover documentation"
    ],
    "upgrade": "Move to Firm Operations when the firm needs controlled files, client self-service, advanced approvals, multi-team access or deeper profitability reporting."
  },
  {
    "name": "Firm Operations",
    "from": 33000,
    "best_for": "Established professional firms that need one connected view across clients, engagements, projects, documents, approvals, fees and management reporting.",
    "promise": "The firm has a clearer operating layer across client work and internal delivery, with access and ownership kept visible.",
    "included": [
      "SPE-20",
      "ENT-02",
      "ENT-11",
      "SEC-09",
      "INF-16",
      "FIN-07",
      "AUT-18",
      "AUT-03",
      "DAT-12"
    ],
    "not_included": [
      "Unlimited clients, users or storage",
      "Legal practice management unless separately selected",
      "Legal, tax, accounting or compliance advice",
      "Third-party storage, e-signature or accounting fees"
    ],
    "provides": [
      "Engagement, client and project records",
      "Secure document areas with agreed user access",
      "Client portal for approved documents or requests where agreed",
      "Document version or status fields where required",
      "Approval and review workflow",
      "Timesheets, work-in-progress, fees and costs",
      "Invoice and payment follow-up",
      "Client and engagement profitability views where data supports it",
      "Role-based access for partners, managers, professionals, support staff and clients",
      "Up to five management reports",
      "Up to two integration assessments",
      "Data import assessment and handover documentation"
    ]
  }
]$plans$::jsonb
where slug = 'professional-services' and plans = '[]'::jsonb;

update public.web_industries set plans = $plans$[
  {
    "name": "Enrolment Foundation",
    "from": 12500,
    "best_for": "Tuition centres, academies, tutors and small training providers that need to turn enquiries into registrations and keep fee information clear.",
    "promise": "Parents, learners and corporate clients have a clear route to enquire and register, and the team sees which enquiries need follow-up.",
    "included": [
      "BW-00",
      "ENT-02",
      "EDU-12",
      "COM-05",
      "Basic reports"
    ],
    "not_included": [
      "Full school management",
      "Online learning platform",
      "Online examination",
      "Parent portal"
    ],
    "provides": [
      "Programme, course and schedule information",
      "Public registration or enquiry route",
      "Lead and prospective learner records",
      "Follow-up stages from enquiry to registration",
      "Intake, class and basic capacity records",
      "Fee or payment transaction records",
      "Basic receipt or payment status workflow where agreed",
      "Admin, trainer and enquiry-management roles",
      "One enrolment report and one payment report",
      "Responsive website implementation",
      "Testing, deployment and handover"
    ],
    "upgrade": "Move to Class Management when the organisation needs attendance, waiting lists, learner portals, certificates or more structured class administration."
  },
  {
    "name": "Class Management",
    "from": 22000,
    "best_for": "Tuition centres, schools, academies and training providers managing several classes, attendance, learners, notices and fees.",
    "promise": "Registration, classes, attendance, fees and learner communication run from one system instead of separate forms, sheets and chat groups.",
    "included": [
      "EDU-12",
      "Learner records",
      "COM-05",
      "INF-16",
      "EDU-13",
      "AUT-18",
      "ENT-02",
      "DAT-12"
    ],
    "not_included": [
      "Full LMS",
      "Online examination",
      "University faculty and credit structure",
      "Accreditation or official reporting approval"
    ],
    "provides": [
      "Everything in Enrolment Foundation, excluding duplicate website work where unchanged",
      "Learner, parent or corporate client records",
      "Intake, class capacity and waiting-list workflow",
      "Class, schedule and attendance records",
      "Portal access for agreed parent, learner or trainer users",
      "Notices, forms or approved documents in the portal",
      "Fee, receipt and payment status records",
      "Certificate templates and issue records",
      "QR verification or expiry only where explicitly included",
      "Basic document automation for certificates or letters",
      "Up to three enrolment, attendance and payment reports",
      "Role-based access for admin, trainer, parent, learner and manager users"
    ],
    "upgrade": "Move to Education Operations when the organisation needs a full LMS, examinations, school or university management, certification and advanced reporting."
  },
  {
    "name": "Education Operations",
    "from": 38500,
    "best_for": "Schools, universities, larger academies or corporate training providers managing several learner groups, programmes, assessments and completion records.",
    "promise": "A clear learner lifecycle, from enrolment through learning, attendance, assessment, payment and completion.",
    "included": [
      "One of: EDU-14, EDU-15 or EDU-09",
      "EDU-01",
      "EDU-03",
      "EDU-13",
      "COM-05",
      "DAT-12"
    ],
    "not_included": [
      "School and university management in one baseline plan",
      "Curriculum or course content writing",
      "Accreditation approval",
      "Remote proctoring fees"
    ],
    "provides": [
      "Learner or student records",
      "Programme, course, class or training records",
      "Enrolment and attendance",
      "Fee or transaction status where agreed",
      "Learning content, lessons and learner progress for the approved LMS scope",
      "Exam question, session, submission, marking and result workflow where agreed",
      "Certificate records, verification or expiry where agreed",
      "Parent, learner, trainer, examiner or administrator roles",
      "Up to five agreed reports or dashboards",
      "One primary integration assessment",
      "Data structure and import assessment",
      "User handover and operational documentation"
    ]
  }
]$plans$::jsonb
where slug = 'education' and plans = '[]'::jsonb;

update public.web_industries set plans = $plans$[
  {
    "name": "Clinic Admin Foundation",
    "from": 10000,
    "best_for": "Clinics and healthcare practices that mainly need to answer front-desk questions and organise non-clinical supplies and admin documents.",
    "promise": "Patients find basic information more easily, and staff have a clearer view of supplies and repeat administrative documents.",
    "included": [
      "BW-00",
      "ENT-08",
      "AUT-18",
      "Basic operational reports"
    ],
    "not_included": [
      "Patient records",
      "Clinical software",
      "Appointment booking",
      "Medical administration"
    ],
    "provides": [
      "Services, opening hours, locations and general enquiry website",
      "Consumables and supply records",
      "Stock in, stock out and adjustment records",
      "Low-stock visibility or reorder levels where agreed",
      "Approved non-clinical letters, forms or statements",
      "Admin and stock roles",
      "One stock report and one operational report",
      "Responsive website implementation",
      "Testing, deployment and handover"
    ],
    "upgrade": "Move to Practice Operations when the organisation needs branch reporting, backup and recovery, more administrative workflow or stronger operational visibility."
  },
  {
    "name": "Practice Operations",
    "from": 15500,
    "best_for": "Healthcare practices with more than one location, or a larger administrative operation that needs reports, backup routines and non-clinical process control.",
    "promise": "Management reviews non-clinical operations across locations, with backup and recovery considered and tested where possible.",
    "included": [
      "BW-00",
      "ENT-08",
      "AUT-18",
      "DAT-12",
      "CAP-17",
      "AUT-03",
      "Branch or location reporting"
    ],
    "not_included": [
      "Patient records",
      "Clinical decision support",
      "Appointment or queue management",
      "Healthcare regulatory or compliance certification"
    ],
    "provides": [
      "Multi-location operational records where agreed",
      "Consumables reporting by location",
      "Administrative document workflow",
      "Branch activity or operational dashboards",
      "Backup schedule and retention assumptions",
      "Restore procedure and restore test where technically possible",
      "Admin, location manager and reporting roles",
      "Up to three operational reports",
      "Basic handover and recovery notes"
    ],
    "upgrade": "Move to Connected Healthcare Workflow only when a patient-related, privacy, audit or healthcare-specific workflow is genuinely required and can be separately assessed."
  },
  {
    "name": "Connected Healthcare Workflow",
    "from": null,
    "best_for": "Healthcare organisations that need a more sensitive workflow assessed first, such as privacy, consent, audit access or administrative messaging around an existing clinic system.",
    "promise": "A documented assessment of the workflow, data boundaries and access before committing to any patient-related or healthcare-specific system.",
    "included": [
      "SEC-14",
      "SEC-05",
      "AUT-11",
      "SOC-14",
      "SPE-02 (assessed separately)",
      "SPE-01 (assessed separately)"
    ],
    "not_included": [
      "Automatic patient-record system",
      "Clinical software or medical advice",
      "Regulatory approval or clinical validation",
      "Patient data migration"
    ],
    "provides": [
      "A documented workflow and data-boundary review",
      "User, role and access requirement mapping",
      "Privacy and consent record requirements where approved",
      "Audit event definition and review responsibility",
      "Administrative message purpose and approval flow",
      "General enquiry or customer communication workflow where appropriate",
      "Integration assessment around an existing system",
      "Non-clinical reports and handover documentation"
    ]
  }
]$plans$::jsonb
where slug = 'healthcare' and plans = '[]'::jsonb;

update public.web_industries set plans = $plans$[
  {
    "name": "Logistics Foundation",
    "from": 15500,
    "best_for": "Distributors, forwarders and delivery operators losing time to repeated shipment documents, late job updates and delayed invoicing.",
    "promise": "The team retypes standard shipment details less and sees job and billing information more clearly.",
    "included": [
      "SPE-05",
      "AUT-18",
      "FIN-07",
      "Basic reports"
    ],
    "not_included": [
      "Mobile driver app",
      "Live GPS tracking",
      "Warehouse management",
      "Fleet management"
    ],
    "provides": [
      "Job or shipment records",
      "Booking and customer information fields",
      "Approved Word, CSV, Excel or JSON source review",
      "One or two agreed document templates and processing rules",
      "Job status and exception fields",
      "Invoice and payment status records",
      "Customer and job lookup",
      "Admin, operations and billing roles",
      "One job report and one billing report",
      "Testing, deployment and handover notes"
    ],
    "upgrade": "Move to Warehouse & Delivery Growth when warehouse, delivery assignment or proof of delivery becomes the main bottleneck."
  },
  {
    "name": "Warehouse & Delivery Growth",
    "from": 27000,
    "best_for": "Logistics businesses that need to connect job records with warehouse handling, delivery status, stock movement and proof of delivery.",
    "promise": "Head office, warehouse and delivery teams share one job status instead of rebuilding the operation through calls and chats.",
    "included": [
      "SPE-05",
      "ENT-09",
      "COM-12",
      "ENT-08",
      "AUT-18",
      "AUT-03",
      "FIN-07"
    ],
    "not_included": [
      "Native driver mobile application",
      "Offline operation",
      "Live GPS tracking",
      "Hardware, barcode scanners or printers"
    ],
    "provides": [
      "Everything in Logistics Foundation, excluding duplicate modules",
      "Receiving, warehouse location, picking and packing records",
      "Stock movement by location",
      "Delivery job assignment and status",
      "Proof-of-delivery record through an approved method",
      "Customer delivery status where agreed",
      "Approval or exception workflow",
      "Up to three operational reports",
      "One standard integration assessment",
      "Role-based access for operations, warehouse, driver or fulfilment and finance users",
      "Testing across agreed office and field workflows"
    ],
    "upgrade": "Move to Logistics Operations when fleet, supply chain, multi-warehouse, sensor or deeper integration requirements become material."
  },
  {
    "name": "Logistics Operations",
    "from": 41500,
    "best_for": "Established logistics, transport or distribution businesses managing several warehouses, vehicles, suppliers, delivery teams and management reports.",
    "promise": "Management sees one connected flow, from supplier or booking through warehouse, transport, delivery confirmation and billing.",
    "included": [
      "SPE-05",
      "SPE-06",
      "ENT-09",
      "ENT-03",
      "COM-12",
      "AUT-18",
      "AUT-03",
      "DAT-12",
      "IOT-11"
    ],
    "not_included": [
      "Unlimited warehouses, vehicles or users",
      "Hardware and sensor purchase",
      "Guaranteed live GPS coverage",
      "Complex ERP replacement"
    ],
    "provides": [
      "Job, shipment and carrier records",
      "Vehicle, driver, trip and expiry records",
      "Warehouse, receiving, picking, packing and dispatch workflow",
      "Supplier and expected delivery records",
      "Delivery assignment and proof-of-delivery workflow",
      "Document processing rules",
      "Approval and exception handling",
      "Management reports for jobs, warehouse, delivery and billing",
      "Role-based access for operations, warehouse, transport, finance and management",
      "Up to two integration assessments",
      "Device monitoring assessment and one supported monitoring workflow where technically feasible",
      "Data import assessment and operational documentation"
    ]
  }
]$plans$::jsonb
where slug = 'logistics' and plans = '[]'::jsonb;

update public.web_industries set plans = $plans$[
  {
    "name": "Booking Foundation",
    "from": 9000,
    "best_for": "Salons, spas and wellness centres that mainly need a professional online presence and a clearer booking process.",
    "promise": "Customers find information and book through a clear route, instead of relying only on WhatsApp and social media messages.",
    "included": [
      "BW-00",
      "COM-10",
      "Basic customer records"
    ],
    "not_included": [
      "Payment deposits",
      "Memberships or recurring billing",
      "POS",
      "Inventory"
    ],
    "provides": [
      "Services or treatment information",
      "Opening hours and location information",
      "Booking availability and appointment records",
      "Booking confirmation and reminder workflow where agreed",
      "Basic customer contact records",
      "Admin and booking staff roles",
      "One booking or appointment report",
      "Responsive website implementation",
      "Testing, deployment and handover"
    ],
    "upgrade": "Move to Customer & Revenue Growth when the business needs to retain regulars, manage memberships, sell products or track revenue."
  },
  {
    "name": "Customer & Revenue Growth",
    "from": 18500,
    "best_for": "Salons, spas and wellness centres that want to connect appointments, customer records, loyalty, memberships, product sales and stock.",
    "promise": "A clear view of appointments, repeat customers, memberships, product sales and stock, instead of managing each area separately.",
    "included": [
      "COM-10",
      "ENT-02",
      "COM-15",
      "COM-08",
      "COM-09",
      "ENT-08",
      "DAT-12"
    ],
    "not_included": [
      "Workforce management",
      "Multi-outlet control",
      "Automated messaging campaigns",
      "Payment provider fees"
    ],
    "provides": [
      "Everything in Booking Foundation, excluding duplicate website work where unchanged",
      "Customer profiles and service history fields where appropriate",
      "Follow-up reminders or customer status records",
      "Loyalty points, rewards and vouchers based on agreed rules",
      "Membership or package records",
      "Invoice, payment and balance status",
      "Service and retail product sales",
      "Product and consumable stock records",
      "Admin, receptionist, therapist and owner roles",
      "Up to three booking, sales and stock reports",
      "One payment or messaging integration assessment"
    ],
    "upgrade": "Move to Beauty Operations when there are more therapists, more than one outlet, complex shifts or larger membership operations."
  },
  {
    "name": "Beauty Operations",
    "from": 28500,
    "best_for": "Growing salons, spas, wellness groups or membership businesses that need control over appointments, staff, customers, products, packages and outlets.",
    "promise": "Management sees how bookings, staff availability, memberships, product sales and stock perform across the operation.",
    "included": [
      "COM-10",
      "ENT-02",
      "COM-15",
      "COM-08",
      "COM-09",
      "ENT-08",
      "ENT-16",
      "AUT-11",
      "DAT-12"
    ],
    "not_included": [
      "Unlimited outlets or staff",
      "Patient or clinical treatment records",
      "Medical administration",
      "Payment gateway fees"
    ],
    "provides": [
      "Booking and availability by outlet or staff member",
      "Customer and service history records where appropriate",
      "Membership, package and renewal records",
      "POS sales for services and retail products",
      "Inventory for products and treatment supplies",
      "Staff, therapist, shift, leave and availability records",
      "Approved reminder or follow-up message workflow",
      "Outlet and staff activity reports",
      "Role-based access for owner, outlet manager, receptionist, therapist and stock users",
      "Up to two integration assessments",
      "Data import assessment and operational handover"
    ]
  }
]$plans$::jsonb
where slug = 'beauty-wellness' and plans = '[]'::jsonb;

commit;

notify pgrst, 'reload schema';
