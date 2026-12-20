export type JourneyStageCopy = {
  id: number;
  code: string;
  title: [string, string];
  shortLabel: [string, string];
  summary: [string, string];
  bullets: ReadonlyArray<[string, string]>;
  accent: string;
};

export const JOURNEY_STAGES: readonly JourneyStageCopy[] = [
  {
    id: 1,
    code: "01",
    title: ["Contribution", "योगदान"],
    shortLabel: ["Contribute", "योगदान"],
    summary: [
      "A community member or organisation prepares clean, usable blankets and chooses a nearby collection centre.",
      "कोई नागरिक या संस्था साफ़, उपयोग योग्य कंबल तैयार कर नज़दीकी संग्रह केंद्र चुनती है।",
    ],
    bullets: [
      ["Fold and pack clean blankets securely", "साफ़ कंबलों को सहेजकर पैक करें"],
      ["Locate an active collection centre", "सक्रिय संग्रह केंद्र खोजें"],
      ["Bring items directly to the drop-off desk", "सीधे संग्रह डेस्क पर जमा करें"],
    ],
    accent: "#C2410C",
  },
  {
    id: 2,
    code: "02",
    title: ["Collection Centre", "संग्रह केंद्र"],
    shortLabel: ["Centre", "केंद्र"],
    summary: [
      "Designated collection-centre staff and volunteers receive incoming blankets and record each batch.",
      "नामित संग्रह केंद्र के कर्मी और स्वयंसेवक प्राप्त कंबलों को स्वीकार करते हैं और प्रत्येक खेप दर्ज करते हैं।",
    ],
    bullets: [
      ["Staff greet contributors and receive lots", "कर्मी योगदानकर्ताओं से खेप प्राप्त करते हैं"],
      ["Quantity, warmth, and source notes logged", "मात्रा, गर्माहट और स्रोत का विवरण दर्ज होता है"],
      ["Incoming lots tied to the specific centre", "प्रत्येक खेप संबंधित केंद्र से जुड़ी रहती है"],
    ],
    accent: "#0369A1",
  },
  {
    id: 3,
    code: "03",
    title: ["Condition Verification", "स्थिति सत्यापन"],
    shortLabel: ["Verify", "सत्यापन"],
    summary: [
      "Every received blanket is inspected before entering usable stock so quality and hygiene are protected.",
      "गुणवत्ता और स्वच्छता बनाए रखने के लिए प्रत्येक प्राप्त कंबल की जांच के बाद ही उसे उपलब्ध भंडार में जोड़ा जाता है।",
    ],
    bullets: [
      ["Clean & usable: ready for distribution", "साफ़ व उपयोगी: वितरण के लिए तैयार"],
      ["Awaiting cleaning: held for washing first", "धुलाई आवश्यक: पहले धुलाई हेतु अलग रखा जाता है"],
      ["Damaged: excluded from usable inventory", "क्षतिग्रस्त: उपयोगी भंडार से बाहर रखा जाता है"],
    ],
    accent: "#B45309",
  },
  {
    id: 4,
    code: "04",
    title: ["Inventory Management", "भंडार प्रबंधन"],
    shortLabel: ["Inventory", "भंडार"],
    summary: [
      "Verified blankets become part of tracked collection-centre inventory with clear status boundaries.",
      "सत्यापित कंबल स्पष्ट स्थिति श्रेणियों के साथ संग्रह केंद्र के ट्रैक किए गए भंडार का हिस्सा बनते हैं।",
    ],
    bullets: [
      ["Separate available, reserved, and in-transit stock", "उपलब्ध, आरक्षित और मार्ग में भंडार अलग दिखते हैं"],
      ["Per-centre visibility across authorised teams", "अधिकृत टीमों को केंद्र-वार स्पष्ट स्थिति मिलती है"],
      ["Every adjustment retains an audit history", "प्रत्येक बदलाव का रिकॉर्ड सुरक्षित रहता है"],
    ],
    accent: "#15803D",
  },
  {
    id: 5,
    code: "05",
    title: ["Relief Need Identification", "राहत आवश्यकता की पहचान"],
    shortLabel: ["Needs", "आवश्यकता"],
    summary: [
      "Shelters record open blanket requests and occupancy, while weather forecasts inform cold-exposure context.",
      "आश्रय स्थल कंबल अनुरोध और निवासियों की संख्या दर्ज करते हैं, और मौसम पूर्वानुमान ठंड के जोखिम का संदर्भ देता है।",
    ],
    bullets: [
      ["Shelter requests track item, size, and warmth", "अनुरोध में वस्तु, आकार और गर्माहट दर्ज होती है"],
      ["Forecasts highlight overnight cold risk", "पूर्वानुमान रात्रिकालीन ठंड के जोखिम को दर्शाता है"],
      ["Weather risk and supply shortage stay distinct", "मौसम जोखिम और आपूर्ति की कमी अलग दिखती है"],
    ],
    accent: "#0369A1",
  },
  {
    id: 6,
    code: "06",
    title: ["Coordination & Planning", "समन्वय एवं योजना"],
    shortLabel: ["Plan", "योजना"],
    summary: [
      "Coordinators review supply shortages alongside available hub stock and prepare distribution proposals.",
      "समन्वयक उपलब्ध भंडार के साथ आपूर्ति की कमी की समीक्षा करते हैं और वितरण प्रस्ताव तैयार करते हैं।",
    ],
    bullets: [
      ["Compare shelter shortages against nearby hubs", "आश्रय की कमी की तुलना नज़दीकी केंद्रों से करें"],
      ["Prepare proposals without automatic dispatch", "बिना स्वतः प्रेषण के वितरण प्रस्ताव तैयार करें"],
      ["Human review guides every allocation decision", "प्रत्येक आवंटन निर्णय मानवीय समीक्षा से होता है"],
    ],
    accent: "#7C3AED",
  },
  {
    id: 7,
    code: "07",
    title: ["Authorised Distribution", "अधिकृत वितरण"],
    shortLabel: ["Dispatch", "वितरण"],
    summary: [
      "Volunteers claim approved tasks, confirm physical pickup counts, and transport blankets to shelters.",
      "स्वयंसेवक स्वीकृत कार्य स्वीकारते हैं, पिकअप की वास्तविक मात्रा की पुष्टि करते हैं और कंबल आश्रय स्थल तक पहुँचाते हैं।",
    ],
    bullets: [
      ["Physical pickup count prevents over-promising", "वास्तविक पिकअप गणना त्रुटियाँ रोकती है"],
      ["Status tracked: Reserved → Collected → En route", "आरक्षित → एकत्रित → मार्ग में की स्पष्ट ट्रैकिंग"],
      ["Vehicle capacity matched to load weight", "वाहन क्षमता के अनुसार सुरक्षित लोड मिलान"],
    ],
    accent: "#C2410C",
  },
  {
    id: 8,
    code: "08",
    title: ["Relief Reached", "राहत पहुँची"],
    shortLabel: ["Delivered", "प्राप्ति"],
    summary: [
      "Shelter staff verify arrival using a handover PIN so every delivered blanket is accounted for with dignity.",
      "आश्रय स्थल कर्मी हैंडओवर पिन से प्राप्ति की पुष्टि करते हैं ताकि प्रत्येक कंबल सम्मानजनक और पारदर्शी रूप से पहुँचे।",
    ],
    bullets: [
      ["PIN verification confirms physical handover", "पिन सत्यापन से वास्तविक सुपुर्दगी की पुष्टि होती है"],
      ["Shelter records update immediately", "आश्रय स्थल के रिकॉर्ड तुरंत अद्यतन होते हैं"],
      ["Clear accountability from drop-off to warmth", "जमा करने से वितरण तक पूर्ण जवाबदेही"],
    ],
    accent: "#15803D",
  },
];

export const LANDING_COPY = {
  brand: ["Blanket Run", "ब्लैंकेट रन"] as [string, string],
  brandSub: ["Winter Relief Coordination", "शीतकालीन राहत समन्वय"] as [string, string],
  nav: {
    home: ["Home", "होम"] as [string, string],
    mission: ["Our Mission", "हमारा मिशन"] as [string, string],
    howItWorks: ["How It Works", "यह कैसे काम करता है"] as [string, string],
    centres: ["Collection Centres", "संग्रह केंद्र"] as [string, string],
    impact: ["Impact", "प्रभाव"] as [string, string],
    about: ["About Us", "हमारे बारे में"] as [string, string],
    login: ["Login", "लॉग इन"] as [string, string],
    openMenu: ["Open navigation menu", "नेविगेशन मेनू खोलें"] as [string, string],
    closeMenu: ["Close navigation menu", "नेविगेशन मेनू बंद करें"] as [string, string],
  },
  hero: {
    eyebrow: ["Community-Powered Winter Relief", "समुदाय संचालित शीतकालीन राहत"] as [string, string],
    headline: ["Warmth Begins With One Blanket.", "गर्माहट एक कंबल से शुरू होती है।"] as [string, string],
    desc: [
      "Bringing communities, collection centres, volunteers, and relief teams together to ensure blankets reach people who need them most.",
      "समुदायों, संग्रह केंद्रों, स्वयंसेवकों और राहत टीमों को जोड़कर यह सुनिश्चित करना कि कंबल सबसे ज़रूरतमंद लोगों तक समय पर पहुँचें।",
    ] as [string, string],
    ctaFind: ["Find a Collection Centre", "संग्रह केंद्र खोजें"] as [string, string],
    ctaJourney: ["Explore How It Works", "प्रक्रिया समझें"] as [string, string],
    ctaPlatform: ["Access the Platform", "प्लेटफ़ॉर्म खोलें"] as [string, string],
    pillar1Title: ["Coordinated drop-off", "समन्वित संग्रह"] as [string, string],
    pillar1Desc: ["Active centres listed with real locations", "वास्तविक स्थानों के साथ सक्रिय केंद्र"] as [string, string],
    pillar2Title: ["Quality-first intake", "गुणवत्ता की जांच"] as [string, string],
    pillar2Desc: ["Clean, washable, and damaged lots separated", "साफ़, धुलाई योग्य व क्षतिग्रस्त कंबल अलग"] as [string, string],
    pillar3Title: ["Verified delivery", "सत्यापित वितरण"] as [string, string],
    pillar3Desc: ["PIN-confirmed handover at each shelter", "प्रत्येक आश्रय स्थल पर पिन-पुष्ट सुपुर्दगी"] as [string, string],
  },
  mission: {
    eyebrow: ["Our Mission", "हमारा मिशन"] as [string, string],
    title: ["Why coordinated relief matters in winter", "सर्दियों में समन्वित राहत क्यों ज़रूरी है"] as [string, string],
    lead: [
      "Generosity alone is not enough when blankets are scattered, unsorted, or sent to the wrong place. Blanket Run connects every link in the chain on one shared operational platform.",
      "जब कंबल बिखरे हों, बिना छँटाई के हों या गलत जगह पहुँच जाएँ, तो केवल उदारता पर्याप्त नहीं होती। ब्लैंकेट रन पूरी राहत श्रृंखला को एक साझा प्लेटफ़ॉर्म पर जोड़ता है।",
    ] as [string, string],
    cards: [
      {
        title: ["Communities hold usable warmth", "समुदाय के पास उपयोगी कंबल हैं"] as [string, string],
        desc: ["Clean blankets sitting unused can protect vulnerable residents when routed responsibly.", "घरों और संस्थाओं में रखे साफ़ कंबल सही समन्वय से ज़रूरतमंदों को सुरक्षा दे सकते हैं।"] as [string, string],
      },
      {
        title: ["Coordination avoids waste", "समन्वय से बर्बादी रुकती है"] as [string, string],
        desc: ["Tracking condition, washing needs, and shelter demand prevents mismatched deliveries.", "स्थिति, धुलाई आवश्यकता और मांग की ट्रैकिंग से गलत या अधूरे वितरण रुकते हैं।"] as [string, string],
      },
      {
        title: ["One shared workspace", "एक साझा कार्यस्थल"] as [string, string],
        desc: ["Collection centres, shelters, volunteers, and coordinators see role-appropriate information.", "संग्रह केंद्र, आश्रय स्थल, स्वयंसेवक और समन्वयक अपनी भूमिका के अनुसार सही जानकारी देखते हैं।"] as [string, string],
      },
      {
        title: ["Human-reviewed decisions", "मानवीय समीक्षा आधारित निर्णय"] as [string, string],
        desc: ["Weather forecasts and shortages guide proposals — staff retain full approval control.", "मौसम और कमी के आँकड़े केवल मार्गदर्शन देते हैं; अंतिम स्वीकृति हमेशा टीम के पास रहती है।"] as [string, string],
      },
    ],
  },
  journey: {
    eyebrow: ["How It Works", "यह कैसे काम करता है"] as [string, string],
    title: ["The eight-stage Blanket Run cycle", "ब्लैंकेट रन का आठ-चरणीय चक्र"] as [string, string],
    subtitle: [
      "Follow a single blanket from community contribution to verified handover at a shelter.",
      "समुदाय के योगदान से लेकर आश्रय स्थल पर सत्यापित वितरण तक एक कंबल की पूरी यात्रा देखें।",
    ] as [string, string],
    stagePrefix: ["Stage", "चरण"] as [string, string],
    prev: ["Previous stage", "पिछला चरण"] as [string, string],
    next: ["Next stage", "अगला चरण"] as [string, string],
    findNearby: ["Find the nearest centre", "नज़दीकी केंद्र खोजें"] as [string, string],
    sceneEyebrow: ["Interactive 3D Relief Journey", "इंटरैक्टिव 3D राहत यात्रा"] as [string, string],
    sceneTitle: ["Explore the connected relief ecosystem", "परस्पर जुड़े राहत तंत्र का अनुभव करें"] as [string, string],
    sceneHint: [
      "Drag to rotate, scroll to zoom, or click any station to inspect its role in the cycle.",
      "घुमाने के लिए खींचें, ज़ूम करने के लिए स्क्रॉल करें, या किसी भी चरण की जानकारी देखने के लिए उस पर क्लिक करें।",
    ] as [string, string],
    resetView: ["Reset view", "दृश्य रीसेट करें"] as [string, string],
    loading3d: ["Loading interactive 3D scene…", "इंटरैक्टिव 3D दृश्य लोड हो रहा है…"] as [string, string],
    fallbackNote: [
      "Showing interactive isometric overview for best accessibility and performance.",
      "बेहतर सुलभता और प्रदर्शन के लिए इंटरैक्टिव आइसोमेट्रिक दृश्य दिखाया जा रहा है।",
    ] as [string, string],
  },
  locator: {
    eyebrow: ["Collection Centres", "संग्रह केंद्र"] as [string, string],
    title: ["Find a Collection Centre Near You", "अपने नज़दीक संग्रह केंद्र खोजें"] as [string, string],
    subtitle: [
      "Locate active drop-off centres where community contributions are received and recorded. Only approved public details are shown.",
      "उन सक्रिय संग्रह केंद्रों को खोजें जहाँ सामुदायिक योगदान प्राप्त और दर्ज किए जाते हैं। यहाँ केवल स्वीकृत सार्वजनिक जानकारी दिखाई जाती है।",
    ] as [string, string],
    searchPlaceholder: ["Search name, locality, or address…", "नाम, क्षेत्र या पते से खोजें…"] as [string, string],
    filterAll: ["All active centres", "सभी सक्रिय केंद्र"] as [string, string],
    filterMapped: ["With map location", "मानचित्र स्थान सहित"] as [string, string],
    viewMap: ["Map", "मानचित्र"] as [string, string],
    viewList: ["List", "सूची"] as [string, string],
    loading: ["Loading active collection centres…", "सक्रिय संग्रह केंद्र लोड हो रहे हैं…"] as [string, string],
    error: ["Unable to load collection centres right now.", "इस समय संग्रह केंद्र लोड नहीं किए जा सके।"] as [string, string],
    retry: ["Try again", "पुनः प्रयास करें"] as [string, string],
    empty: ["No active collection centres match your search.", "आपकी खोज से कोई सक्रिय संग्रह केंद्र नहीं मिला।"] as [string, string],
    activeBadge: ["Active centre", "सक्रिय केंद्र"] as [string, string],
    noCoords: ["Map location unavailable — address shown for reference.", "मानचित्र स्थान उपलब्ध नहीं है — संदर्भ के लिए पता दिया गया है।"] as [string, string],
    directions: ["Get directions", "दिशा-निर्देश प्राप्त करें"] as [string, string],
    publicContact: ["Contact", "संपर्क"] as [string, string],
    locality: ["Locality", "क्षेत्र"] as [string, string],
    privacyNote: [
      "For safety and operational accuracy, internal inventory counts, private notes, and inactive or archived centres are not displayed publicly.",
      "सुरक्षा और सटीकता के लिए आंतरिक भंडार संख्या, निजी टिप्पणियाँ और निष्क्रिय या संग्रहीत केंद्र सार्वजनिक रूप से नहीं दिखाए जाते।",
    ] as [string, string],
  },
  impact: {
    eyebrow: ["Transparent Impact", "पारदर्शी प्रभाव"] as [string, string],
    title: ["Accountability over assumptions", "अनुमान नहीं, पारदर्शी जवाबदेही"] as [string, string],
    lead: [
      "Blanket Run does not publish inflated estimates or unverified counters. Every operational figure inside the platform is tied to a recorded intake, claim, or PIN-verified shelter handover.",
      "ब्लैंकेट रन बढ़ा-चढ़ाकर आँकड़े प्रकाशित नहीं करता। प्लेटफ़ॉर्म के प्रत्येक आँकड़े का आधार वास्तविक दर्ज खेप, कार्य और पिन-सत्यापित आश्रय सुपुर्दगी है।",
    ] as [string, string],
    items: [
      ["No fabricated statistics", "कोई काल्पनिक आँकड़े नहीं"] as [string, string],
      ["Separate weather risk & shortages", "मौसम जोखिम व कमी का अलग विश्लेषण"] as [string, string],
      ["Condition-checked before dispatch", "वितरण से पहले स्थिति की जांच"] as [string, string],
      ["Audit trail for every change", "प्रत्येक बदलाव का सुरक्षित रिकॉर्ड"] as [string, string],
    ],
  },
  about: {
    eyebrow: ["About Us", "हमारे बारे में"] as [string, string],
    title: ["Built for dignified winter relief operations", "सम्मानजनक शीतकालीन राहत संचालन के लिए निर्मित"] as [string, string],
    body: [
      "Blanket Run is a role-based humanitarian operations platform connecting administrators, coordinators, collection-centre managers, shelter staff, and volunteers on one reliable workflow — supported by live shelter-specific weather forecasts from Open-Meteo.",
      "ब्लैंकेट रन एक भूमिका-आधारित मानवीय संचालन प्लेटफ़ॉर्म है जो प्रशासकों, समन्वयकों, संग्रह केंद्र प्रबंधकों, आश्रय स्थल कर्मियों और स्वयंसेवकों को एक विश्वसनीय कार्यप्रणाली से जोड़ता है — Open-Meteo के आश्रय-विशिष्ट मौसम पूर्वानुमान सहित।",
    ] as [string, string],
    rolesTitle: ["Five coordinated roles", "पाँच समन्वित भूमिकाएँ"] as [string, string],
    footerCopy: ["Blanket Run — Winter Relief Coordination Platform", "ब्लैंकेट रन — शीतकालीन राहत समन्वय प्लेटफ़ॉर्म"] as [string, string],
    mapAttribution: ["Map data © OpenStreetMap contributors", "मानचित्र डेटा © OpenStreetMap योगदानकर्ता"] as [string, string],
    weatherAttribution: ["Weather data by Open-Meteo.com", "मौसम डेटा: Open-Meteo.com"] as [string, string],
  },
};
