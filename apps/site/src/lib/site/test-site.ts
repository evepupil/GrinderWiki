import templateMessages from "@/locales/en.json";
import { createI18n, type I18n } from "@/lib/i18n/translator";
import { lookupText, mergeMessages } from "@/lib/i18n/messages";
import { localeByCode } from "@/lib/i18n/paths";
import { createSiteModel, type SiteSpec } from "./model";
import type { DisplayConfig, MessageTree } from "./schema";
import { slugify } from "./slug";

// 单元测试用的样例站点：一个磨豆机参数站的站点包（参数、展示配置、英语文字），测试只拿它当真实的配置用，
// 不代表模板只能做磨豆机。改模板逻辑时，这份样例保持和真实站点包同一种写法。

const parameters: SiteSpec["parameters"] = [
  {
    key: "grinder_type",
    type: "enum",
    unit: null,
    options: ["electric", "manual"],
  },
  {
    key: "burr_shape",
    type: "enum",
    unit: null,
    options: ["flat", "conical"],
  },
  {
    key: "burr_diameter",
    type: "number",
    unit: "mm",
    options: [],
  },
  {
    key: "burr_material",
    type: "text",
    unit: null,
    options: [],
  },
  {
    key: "burr_model",
    type: "text",
    unit: null,
    options: [],
  },
  {
    key: "adjustment",
    type: "enum",
    unit: null,
    options: ["stepped", "stepless"],
  },
  {
    key: "settings",
    type: "text",
    unit: null,
    options: [],
  },
  {
    key: "adjustment_resolution",
    type: "text",
    unit: null,
    options: [],
  },
  {
    key: "capacity",
    type: "number",
    unit: "g",
    options: [],
  },
  {
    key: "weight",
    type: "number",
    unit: "g",
    options: [],
  },
  {
    key: "length",
    type: "number",
    unit: "mm",
    options: [],
  },
  {
    key: "width",
    type: "number",
    unit: "mm",
    options: [],
  },
  {
    key: "height",
    type: "number",
    unit: "mm",
    options: [],
  },
  {
    key: "power",
    type: "number",
    unit: "W",
    options: [],
  },
  {
    key: "rpm",
    type: "number",
    unit: "rpm",
    options: [],
  },
  {
    key: "grind_speed",
    type: "number",
    unit: "g/s",
    options: [],
  },
  {
    key: "scale_dosing",
    type: "boolean",
    unit: null,
    options: [],
  },
  {
    key: "brew_methods",
    type: "multiselect",
    unit: null,
    options: ["espresso", "filter", "French press", "AeroPress", "cold brew", "moka pot", "Turkish"],
  },
  {
    key: "release_year",
    type: "number",
    unit: "year",
    options: [],
  },
  {
    key: "made_in",
    type: "text",
    unit: null,
    options: [],
    format: "country",
  },
  {
    key: "body_material",
    type: "text",
    unit: null,
    options: [],
  },
  {
    key: "handle",
    type: "text",
    unit: null,
    options: [],
  },
  {
    key: "manual_url",
    type: "text",
    unit: null,
    options: [],
    format: "url",
  },
];

const display = {
  specGroups: [
    {
      id: "basics",
      parameters: ["grinder_type", "brew_methods", "release_year", "made_in", "body_material", "handle"],
    },
    {
      id: "burrs",
      parameters: ["burr_shape", "burr_diameter", "burr_material", "burr_model"],
    },
    {
      id: "grinding",
      parameters: ["adjustment", "settings", "adjustment_resolution", "grind_speed", "scale_dosing"],
    },
    {
      id: "size",
      parameters: ["capacity", "weight", "height", "width", "length"],
    },
    {
      id: "electrical",
      parameters: ["power", "rpm"],
      hideWhen: {
        grinder_type: "manual",
      },
    },
  ],
  parameters: {
    burr_diameter: {
      display: "millimeters",
      better: "higher",
      position: true,
    },
    grind_speed: {
      better: "higher",
      position: true,
      hideWhen: {
        grinder_type: "manual",
      },
    },
    scale_dosing: {
      hideWhen: {
        grinder_type: "manual",
      },
    },
    settings: {
      hideWhen: {
        adjustment: "stepless",
      },
    },
    handle: {
      hideWhen: {
        grinder_type: "electric",
      },
    },
    capacity: {
      display: "capacity",
      better: "higher",
      position: true,
    },
    weight: {
      better: "lower",
      position: true,
    },
    height: {
      position: true,
    },
    width: {
      position: true,
    },
    length: {
      position: true,
    },
    power: {
      position: true,
    },
    rpm: {
      position: true,
    },
  },
  scenes: [
    {
      id: "electric",
      icon: "zap",
      when: {
        grinder_type: "electric",
      },
    },
    {
      id: "manual",
      icon: "hand",
      when: {
        grinder_type: "manual",
      },
    },
    {
      id: "flat",
      icon: "disc-3",
      when: {
        burr_shape: "flat",
      },
    },
    {
      id: "conical",
      icon: "cone",
      when: {
        burr_shape: "conical",
      },
    },
    {
      id: "large-burrs",
      icon: "target",
      when: {
        burr_diameter: {
          atLeast: 60,
        },
      },
    },
    {
      id: "stepless",
      icon: "infinity",
      when: {
        adjustment: "stepless",
      },
    },
    {
      id: "portable",
      icon: "backpack",
      when: {
        grinder_type: "manual",
        weight: {
          atMost: 800,
        },
      },
    },
    {
      id: "scale",
      icon: "scale",
      when: {
        scale_dosing: true,
      },
    },
    {
      id: "espresso",
      icon: "coffee",
      when: {
        brew_methods: "espresso",
      },
    },
    {
      id: "pour-over",
      icon: "droplet",
      when: {
        brew_methods: "filter",
      },
    },
  ],
  filters: [
    {
      id: "type",
      param: "grinder_type",
      control: "choice",
    },
    {
      id: "burr",
      param: "burr_diameter",
      control: "range",
      step: 1,
    },
    {
      id: "weight",
      param: "weight",
      control: "range",
      step: 20,
    },
    {
      id: "shape",
      param: "burr_shape",
      control: "choice",
    },
    {
      id: "adjustment",
      param: "adjustment",
      control: "choice",
    },
    {
      builtin: "brands",
    },
    {
      builtin: "countries",
    },
    {
      id: "scale",
      param: "scale_dosing",
      control: "feature",
      icon: "scale",
    },
    {
      builtin: "availability",
    },
  ],
  search: {
    segments: [
      {
        filter: "type",
      },
      {
        filter: "burr",
        presets: [
          {
            id: "small",
            min: 0,
            max: 49,
          },
          {
            id: "mid",
            min: 50,
            max: 59,
          },
          {
            id: "large",
            min: 60,
            max: 200,
          },
        ],
      },
    ],
  },
  sort: {
    newest: "release_year",
    fields: [
      {
        id: "burr",
        param: "burr_diameter",
        first: "desc",
      },
      {
        id: "weight",
        param: "weight",
        first: "asc",
      },
      {
        id: "capacity",
        param: "capacity",
        first: "desc",
      },
      {
        id: "speed",
        param: "grind_speed",
        first: "desc",
      },
      {
        id: "height",
        param: "height",
        first: "asc",
      },
      {
        id: "width",
        param: "width",
        first: "asc",
      },
      {
        id: "depth",
        param: "length",
        first: "asc",
      },
      {
        id: "power",
        param: "power",
        first: "desc",
      },
      {
        id: "rpm",
        param: "rpm",
        first: "desc",
      },
    ],
  },
  table: {
    columns: [
      "grinder_type",
      "burr_shape",
      "burr_diameter",
      "burr_material",
      "adjustment",
      "settings",
      "grind_speed",
      "scale_dosing",
      "capacity",
      "weight",
      "height",
      "width",
      "length",
      "power",
      "rpm",
    ],
    defaults: ["burr_diameter", "burr_shape", "adjustment", "weight", "capacity"],
  },
  home: {
    sections: [
      {
        scene: "electric",
        sort: "burr-desc",
      },
      {
        scene: "manual",
        sort: "weight-asc",
      },
      {
        scene: "scale",
        sort: "burr-desc",
      },
    ],
  },
  card: {
    headline: "burr_diameter",
    lines: [
      ["@brand", "grinder_type"],
      ["burr_shape", "adjustment"],
    ],
    emphasis: "weight",
  },
  picker: ["@brand", "grinder_type", "burr_diameter"],
  keyFacts: {
    headline: "burr_diameter",
    fallback: "weight",
    cells: ["grinder_type", "adjustment", "weight", "capacity"],
    secondary: "weight",
    manual: "manual_url",
  },
  summaryLine: ["burr_diameter", "adjustment", "weight"],
  highlights: [
    {
      id: "burrs",
      kind: "value",
      param: "burr_diameter",
      position: true,
      icon: "circle-dot",
      iconBy: {
        param: "burr_shape",
        icons: {
          flat: "disc-3",
          conical: "cone",
        },
      },
    },
    {
      id: "adjustment",
      kind: "option",
      param: "adjustment",
      detail: {
        param: "settings",
        for: ["stepped"],
      },
      icons: {
        stepless: "infinity",
        stepped: "list-ordered",
      },
    },
    {
      id: "scale",
      kind: "flag",
      param: "scale_dosing",
      icon: "scale",
    },
    {
      id: "portable",
      kind: "scene",
      scene: "portable",
      param: "weight",
      icon: "backpack",
    },
  ],
  questions: [
    {
      id: "burrs",
      params: ["burr_diameter", "burr_shape", "burr_model"],
      requireAny: ["burr_diameter", "burr_shape"],
    },
    {
      id: "adjustment",
      params: ["adjustment", "settings"],
      requireAny: ["adjustment"],
      citeOnly: {
        settings: {
          adjustment: "stepped",
        },
      },
    },
    {
      id: "weight",
      params: ["weight"],
    },
    {
      id: "capacity",
      params: ["capacity"],
    },
    {
      id: "scale",
      params: ["scale_dosing"],
    },
    {
      id: "speed",
      params: ["grind_speed"],
    },
  ],
  superlatives: ["burr_diameter", "weight", "capacity", "grind_speed"],
  rankings: {
    size: 20,
    scopes: [
      {
        id: "all",
        suffix: "",
      },
      {
        id: "electric",
        scene: "electric",
        suffix: "-electric",
      },
      {
        id: "manual",
        scene: "manual",
        suffix: "-hand",
      },
    ],
    metrics: [
      {
        param: "burr_diameter",
        slug: "largest-burrs",
      },
      {
        param: "weight",
        slug: "lightest",
      },
      {
        param: "capacity",
        slug: "biggest-hopper",
      },
      {
        param: "grind_speed",
        slug: "fastest",
      },
    ],
    facts: ["@brand", "grinder_type", "burr_diameter", "weight"],
  },
  differences: {
    options: ["grinder_type", "burr_shape", "adjustment"],
    numbers: ["burr_diameter", "weight", "capacity", "grind_speed"],
    flags: ["scale_dosing"],
  },
  similarity: {
    options: [
      {
        param: "grinder_type",
        weight: 100,
      },
      {
        param: "burr_shape",
        weight: 2,
      },
      {
        param: "adjustment",
        weight: 0.5,
      },
    ],
    numbers: [
      {
        param: "burr_diameter",
        scale: "linear",
        weight: 0.125,
        missing: 1.5,
      },
      {
        param: "weight",
        scale: "log",
        weight: 3,
        missing: 1.5,
      },
    ],
    minFacts: 8,
  },
  position: {
    peers: "grinder_type",
    minPeers: 5,
  },
  glossary: {
    links: {
      burr_diameter: [
        {
          sort: "burr-desc",
          label: "burrSize",
        },
      ],
      weight: [
        {
          sort: "weight-asc",
          label: "weight",
        },
      ],
      capacity: [
        {
          sort: "capacity-desc",
          label: "capacity",
        },
      ],
      burr_shape: [
        {
          scene: "flat",
        },
        {
          scene: "conical",
        },
      ],
      adjustment: [
        {
          scene: "stepless",
        },
      ],
      grinder_type: [
        {
          scene: "electric",
        },
        {
          scene: "manual",
        },
      ],
      scale_dosing: [
        {
          scene: "scale",
        },
      ],
    },
  },
} as DisplayConfig;

export const testSiteMessages: MessageTree = {
  noun: {
    one: "grinder",
    other: "grinders",
    a: "a grinder",
    title: "Grinders",
    titleOne: "Grinder",
  },
  meta: {
    home: {
      title: "{site} · Coffee grinder specs",
      description:
        "Compare coffee grinder specs — burr size, weight, capacity and adjustment — with links to official sources.",
    },
    brands: {
      description: "Every coffee grinder brand we list, grouped by the country the brand is based in.",
    },
    brand: {
      description:
        "Specs for {count} {brand} coffee {count, plural, one {grinder} other {grinders}}{hasCountry, select, yes { from {country}} other {}}, with links to official sources.",
    },
    country: {
      title: "Coffee grinders from {country}",
      description: "Specs for {count} coffee grinders from brands based in {country}: {brands}.",
    },
    compare: {
      description: "Compare coffee grinder specs side by side, with links to official sources.",
    },
    glossary: {
      title: "Coffee grinder glossary",
      description:
        "What each coffee grinder spec means and how to read it: burr size, burr shape, adjustment and more.",
    },
    term: {
      description: "{summary} How to read it, and the typical range across the coffee grinders we list.",
    },
    rankings: {
      description: "Coffee grinders ranked by burr size, weight, hopper capacity and grind speed.",
    },
  },
  catalog: {
    heading: "Coffee grinder specifications",
  },
  groups: {
    basics: "Basics",
    burrs: "Burrs",
    grinding: "Grinding",
    size: "Capacity & size",
    electrical: "Electrical",
  },
  params: {
    grinder_type: {
      name: "Type",
      term: "Grinder type",
      description: "Electric grinders run on a motor; manual grinders are turned by hand.",
      options: {
        electric: "Electric",
        manual: "Manual",
      },
      guide: [
        "Electric grinders suit daily use and larger batches, and are the usual choice for espresso at home.",
        "Manual grinders need no power, are quiet and travel well, but take more time and effort for each dose.",
      ],
    },
    brew_methods: {
      name: "Brew methods",
      description: "Brewing methods the manufacturer lists as compatible.",
      options: {
        espresso: "Espresso",
        filter: "Filter",
        "French press": "French press",
        AeroPress: "AeroPress",
        "cold brew": "Cold brew",
        "moka pot": "Moka pot",
        Turkish: "Turkish",
      },
      guide: [
        "This is the manufacturer's own list. Espresso needs fine, precise adjustment; filter methods need even, coarser grounds.",
      ],
    },
    release_year: {
      name: "Release year",
      description: "Year the grinder first went on sale.",
      guide: [
        "We show a year only when the manufacturer or its launch announcement states it. A recent release often brings newer burrs and features.",
      ],
    },
    made_in: {
      name: "Made in",
      description: "Where the grinder is made, as the manufacturer states it.",
      guide: [
        'Taken from the manufacturer\'s own "Made in" or "Manufactured in" statement; we leave it blank otherwise.',
        "Where a grinder is made can differ from where the brand is based, so the two are listed separately.",
      ],
    },
    body_material: {
      name: "Body",
      term: "Body material",
      description: "Main material of the body.",
      guide: [
        "Metal bodies feel sturdier and add weight; plastic keeps a grinder light. The burrs affect the grind far more than the body.",
      ],
    },
    handle: {
      name: "Handle",
      description: "Handle design or material.",
      guide: [
        "On hand grinders, a longer handle takes less effort to turn, and folding or removable handles pack smaller.",
      ],
    },
    burr_shape: {
      name: "Burr shape",
      description: "Flat burrs are two parallel rings; conical burrs are a cone turning inside a ring.",
      options: {
        flat: "Flat",
        conical: "Conical",
      },
      guide: [
        "Both shapes can grind well. Flat burrs are common in larger electric grinders; conical burrs are common in hand grinders and compact electric models.",
      ],
    },
    burr_diameter: {
      name: "Burr size",
      description: "Nominal diameter of the burr set.",
      best: "Largest",
      more: "Larger than",
      less: "Smaller than",
      guide: [
        "Bigger burrs have more cutting surface, so they usually grind faster and stay cooler.",
        "Compare sizes within the same shape: a 48 mm conical set and a 48 mm flat set are not equivalent.",
      ],
    },
    burr_material: {
      name: "Burr material",
      description: "What the burrs are made of.",
      guide: [
        "Most burrs are hardened steel; some are ceramic or coated. Material mostly affects how long the burrs stay sharp.",
      ],
    },
    burr_model: {
      name: "Burr model",
      description: "The manufacturer's name for the burr set.",
      guide: ["Makers often reuse burr sets across models. The same burr model means the same cutting geometry."],
    },
    adjustment: {
      name: "Adjustment",
      description: "Stepped grinders click between fixed settings; stepless ones adjust continuously.",
      options: {
        stepped: "Stepped",
        stepless: "Stepless",
      },
      guide: [
        "Stepped grinders click between fixed settings, which makes a setting easy to return to.",
        "Stepless grinders adjust continuously, which allows fine tuning between steps — useful for espresso.",
      ],
    },
    settings: {
      name: "Settings",
      term: "Grind settings",
      description: "Number or names of grind settings, as stated by the manufacturer.",
      guide: [
        "More settings mean finer control, but the count alone doesn't tell you how big each step is. Check the adjustment step when it's listed.",
      ],
    },
    adjustment_resolution: {
      name: "Adjustment step",
      description: "Smallest stated change between settings.",
      guide: [
        "A smaller step means finer control. Makers state it in different ways — microns per click, or macro and micro steps — so compare like with like.",
      ],
    },
    grind_speed: {
      name: "Grind speed",
      description: "Grams of coffee ground per second.",
      best: "Fastest",
      more: "Faster than",
      less: "Slower than",
      guide: [
        "Grams of ground coffee per second. It matters for larger batches; for a single dose the difference is a few seconds.",
      ],
    },
    scale_dosing: {
      name: "Built-in scale",
      description: "Whether the grinder can dose by weight.",
      guide: ["A built-in scale lets the grinder stop at a target weight, so you don't need a separate scale."],
    },
    capacity: {
      name: "Hopper",
      term: "Hopper capacity",
      description: "Most beans the hopper holds.",
      best: "Largest",
      more: "Larger than",
      less: "Smaller than",
      guide: [
        "A big hopper suits people who store beans in the grinder. Single-dose grinders have small hoppers because you weigh and grind one dose at a time.",
      ],
    },
    weight: {
      name: "Weight",
      description: "Weight without packaging.",
      best: "Lightest",
      more: "Heavier than",
      less: "Lighter than",
      guide: [
        "Heavier electric grinders tend to be sturdier and stay put on the counter. For hand grinders, lighter is easier to hold and to carry.",
      ],
    },
    height: {
      name: "Height",
      description: "Overall height.",
      more: "Taller than",
      less: "Shorter than",
      guide: ["Check the height against the space under your cabinets, with the hopper fitted."],
    },
    width: {
      name: "Width",
      description: "Overall width.",
      more: "Wider than",
      less: "Narrower than",
      guide: ["Width tells you how much counter space the grinder needs."],
    },
    length: {
      name: "Depth",
      description: "Overall depth, front to back.",
      more: "Deeper than",
      less: "Shallower than",
      guide: ["Depth matters on shallow counters and shelves."],
    },
    power: {
      name: "Power",
      description: "Rated electrical input power.",
      more: "More powerful than",
      less: "Less powerful than",
      guide: [
        "Rated motor power in watts. It hints at how easily the motor handles dense beans; burr size and design matter more.",
      ],
    },
    rpm: {
      name: "Burr speed",
      description: "How fast the burrs turn.",
      more: "Faster than",
      less: "Slower than",
      guide: ["How fast the burrs turn, in revolutions per minute. Slower burrs can reduce heat and static."],
    },
    manual_url: {
      name: "Manual",
      description: "Link to the manufacturer's product manual.",
    },
  },
  scenes: {
    electric: {
      label: "Electric",
      title: "Electric grinders",
      results: "{count, plural, one {# electric grinder} other {# electric grinders}}",
    },
    manual: {
      label: "Hand grinders",
      title: "Hand grinders",
      results: "{count, plural, one {# hand grinder} other {# hand grinders}}",
    },
    flat: {
      label: "Flat burrs",
      title: "Flat burr grinders",
      results: "{count, plural, one {# flat burr grinder} other {# flat burr grinders}}",
    },
    conical: {
      label: "Conical burrs",
      title: "Conical burr grinders",
      results: "{count, plural, one {# conical burr grinder} other {# conical burr grinders}}",
    },
    "large-burrs": {
      label: "Large burrs",
      title: "Grinders with 60 mm+ burrs",
      results: "{count, plural, one {# grinder with 60 mm+ burrs} other {# grinders with 60 mm+ burrs}}",
    },
    stepless: {
      label: "Stepless",
      title: "Stepless grinders",
      results: "{count, plural, one {# stepless grinder} other {# stepless grinders}}",
    },
    portable: {
      label: "Portable",
      title: "Portable hand grinders",
      results: "{count, plural, one {# portable hand grinder} other {# portable hand grinders}}",
    },
    scale: {
      label: "Built-in scale",
      title: "Grinders with a built-in scale",
      results: "{count, plural, one {# grinder with a built-in scale} other {# grinders with a built-in scale}}",
    },
    espresso: {
      label: "Espresso",
      title: "Espresso grinders",
      results: "{count, plural, one {# espresso grinder} other {# espresso grinders}}",
    },
    "pour-over": {
      label: "Pour-over",
      title: "Pour-over grinders",
      results: "{count, plural, one {# pour-over grinder} other {# pour-over grinders}}",
    },
  },
  filters: {
    type: {
      title: "Grinder type",
      help: "Electric grinders run on a motor; hand grinders are turned with a crank.",
      any: "Any type",
    },
    burr: {
      title: "Burr size",
      help: "Nominal diameter of the burr set.",
      any: "Any burr size",
      chip: "Burrs {range}",
      presets: {
        small: "Under 50 mm",
        mid: "50–59 mm",
        large: "60 mm and up",
      },
    },
    weight: {
      title: "Weight",
      help: "Product weight without packaging.",
    },
    shape: {
      title: "Burr shape",
      help: "Flat burrs are two parallel rings; conical burrs are a cone turning inside a ring.",
      any: "Any shape",
      chips: {
        flat: "Flat burrs",
        conical: "Conical burrs",
      },
    },
    adjustment: {
      title: "Adjustment",
      help: "Stepped grinders click between fixed settings; stepless ones adjust continuously.",
    },
    scale: {
      label: "Built-in scale",
    },
  },
  sort: {
    burr: {
      desc: {
        short: "Largest",
        label: "Largest burrs",
      },
      asc: {
        short: "Smallest",
        label: "Smallest burrs",
      },
    },
    weight: {
      asc: {
        short: "Lightest",
      },
      desc: {
        short: "Heaviest",
      },
    },
    capacity: {
      desc: {
        short: "Biggest",
        label: "Biggest hopper",
      },
      asc: {
        short: "Smallest",
        label: "Smallest hopper",
      },
    },
    speed: {
      desc: {
        short: "Fastest",
        label: "Fastest grinding",
      },
      asc: {
        short: "Slowest",
        label: "Slowest grinding",
      },
    },
    height: {
      asc: {
        short: "Shortest",
      },
      desc: {
        short: "Tallest",
      },
    },
    width: {
      asc: {
        short: "Narrowest",
      },
      desc: {
        short: "Widest",
      },
    },
    depth: {
      asc: {
        short: "Shallowest",
      },
      desc: {
        short: "Deepest",
      },
    },
    power: {
      desc: {
        short: "Most",
        label: "Most power",
      },
      asc: {
        short: "Least",
        label: "Least power",
      },
    },
    rpm: {
      desc: {
        short: "Fastest",
        label: "Fastest burrs",
      },
      asc: {
        short: "Slowest",
        label: "Slowest burrs",
      },
    },
  },
  phrases: {
    subtitle:
      "{grinder_type_option, select, manual {Manual grinder} electric {Electric grinder} other {Coffee grinder}}{burr_shape_option, select, flat { with flat burrs} conical { with conical burrs} other {}}",
    headlineSuffix: "{burr_shape_option, select, flat {flat burrs} conical {conical burrs} other {burrs}}",
    summary: {
      burr_diameter: "{burr_diameter} burrs",
    },
    card: {
      burr_shape: "{burr_shape_option, select, flat {Flat burrs} conical {Conical burrs} other {}}",
    },
    rankingFacts: {
      burr_diameter: "{burr_diameter} {burr_shape_option, select, flat {flat } conical {conical } other {}}burrs",
    },
    comparison: "{a} vs {b} burrs",
  },
  highlights: {
    burrs: {
      title: "{burr_diameter} {burr_shape_option, select, flat {flat } conical {conical } other {}}burrs",
      text: "{hasPosition, select, yes {{position}.} other {Burr size from the manufacturer.}}",
    },
    adjustment: {
      stepless: {
        title: "Stepless adjustment",
        text: "Grind size changes continuously, with no fixed clicks.",
      },
      stepped: {
        title: "Stepped adjustment",
        text: "{hasDetail, select, yes {{detail}.} other {Clicks between fixed settings.}}",
      },
    },
    scale: {
      title: "Built-in scale",
      text: "Doses by weight, so there is no separate scale to use.",
    },
    portable: {
      title: "Travel-friendly",
      text: "Weighs {weight}.",
    },
  },
  superlatives: {
    burr_diameter: {
      label: "Largest burrs",
      text: "The biggest burr set of the {count} grinders we list.",
    },
    weight: {
      label: "Lightest",
      text: "The lightest of the {count} grinders we list.",
    },
    capacity: {
      label: "Biggest hopper",
      text: "Holds the most beans of the {count} grinders we list.",
    },
    grind_speed: {
      label: "Fastest grind",
      text: "The fastest stated grind speed of the {count} grinders we list.",
    },
  },
  questions: {
    burrs: {
      question: "What burrs does the {name} use?",
      answer:
        "{has_burr_diameter, select, yes {{burr_diameter} {burr_shape_option, select, flat {flat burrs} conical {conical burrs} other {burrs}}} other {{burr_shape_option, select, flat {Flat burrs} conical {Conical burrs} other {Burrs}}}}{has_burr_model, select, yes { ({burr_model})} other {}}.",
    },
    adjustment: {
      question: "Is the {name} stepless?",
      answer:
        "{adjustment_option, select, stepless {Yes. Grind size adjusts continuously, without fixed steps.} other {No. It has stepped settings{has_settings, select, yes {: {settings}} other {}}.}}",
    },
    weight: {
      question: "How much does the {name} weigh?",
      answer: "{weight}.",
    },
    capacity: {
      question: "How many beans does the {name} hold?",
      answer: "Up to {capacity} in the hopper.",
    },
    scale: {
      question: "Does the {name} have a built-in scale?",
      answer: "{scale_dosing_option, select, yes {Yes. It can dose by weight.} other {No.}}",
    },
    speed: {
      question: "How fast does the {name} grind?",
      answer: "{grind_speed}.",
    },
  },
  rankings: {
    titles: {
      burr_diameter: {
        all: "Grinders with the largest burrs",
        electric: "Electric grinders with the largest burrs",
        manual: "Hand grinders with the largest burrs",
      },
      weight: {
        all: "Lightest grinders",
        electric: "Lightest electric grinders",
        manual: "Lightest hand grinders",
      },
      capacity: {
        all: "Grinders with the biggest hoppers",
        electric: "Electric grinders with the biggest hoppers",
        manual: "Hand grinders with the biggest hoppers",
      },
      grind_speed: {
        all: "Fastest grinders",
        electric: "Fastest electric grinders",
        manual: "Fastest hand grinders",
      },
    },
  },
  differences: {
    options: {
      grinder_type: "{value, select, manual {is a hand grinder} electric {is electric} other {is {value}}}",
      burr_shape: "{value, select, flat {uses flat burrs} conical {uses conical burrs} other {uses {value} burrs}}",
      adjustment: "{value, select, stepless {is stepless} stepped {is stepped} other {is {value}}}",
    },
    numbers: {
      burr_diameter: {
        pair: "{name} has larger burrs: {value} vs {other}.",
        group: "Largest burrs: {name} ({value}).",
      },
      weight: {
        pair: "{name} is lighter: {value} vs {other}.",
        group: "Lightest: {name} ({value}).",
      },
      capacity: {
        pair: "{name} holds more beans: {value} vs {other}.",
        group: "Biggest hopper: {name} ({value}).",
      },
      grind_speed: {
        pair: "{name} grinds faster: {value} vs {other}.",
        group: "Fastest grind: {name} ({value}).",
      },
    },
    flags: {
      scale_dosing: "Only {name} has a built-in scale.",
    },
  },
  position: {
    every: "{phrase} every other {peers, select, electric {electric grinder} manual {hand grinder} other {grinder}}",
    share:
      "{phrase} {percent} of {peers, select, electric {electric grinders} manual {hand grinders} other {grinders}}",
    average: "About average for {peers, select, electric {electric grinders} manual {hand grinders} other {grinders}}",
  },
  glossaryLinks: {
    burrSize: "Grinders by burr size",
    weight: "Grinders by weight",
    capacity: "Grinders by hopper capacity",
  },
};

export const testSpec: SiteSpec = {
  site: {
    id: "test",
    name: "Grinder Index",
    origin: null,
    contactEmail: null,
    accentColor: "#D62F45",
    accentColorDark: "#F0566A",
    adsEnabled: false,
    defaultLocale: "en",
    locales: [
      { code: "en", tag: "en-US", label: "English (US)", units: "us" },
      { code: "de", tag: "de-DE", label: "Deutsch", units: "metric" },
    ],
  },
  parameters,
  display,
  icons: { mark: '<svg viewBox="0 0 32 32"></svg>', headline: null },
  termSlugs: {},
};

/** 按默认语言的术语名算出术语页网址片段，和构建时（load.ts）的算法一致。 */
function withTermSlugs(spec: SiteSpec): SiteSpec {
  const termSlugs = Object.fromEntries(
    spec.parameters.map((parameter) => {
      const name =
        lookupText(testSiteMessages, ["params", parameter.key, "term"]) ??
        lookupText(testSiteMessages, ["params", parameter.key, "name"]) ??
        parameter.key;
      return [parameter.key, slugify(name)];
    }),
  );
  return { ...spec, termSlugs };
}

export const testSite = createSiteModel(withTermSlugs(testSpec));

/** 样例站点某种语言的文字；de 用公制单位，只有模板的英语文字（缺的句子退回英语）。 */
export function testI18n(code = "en", extra?: MessageTree): I18n {
  const messages = mergeMessages(templateMessages as MessageTree, testSiteMessages, extra);
  return createI18n({ site: testSite, locale: localeByCode(testSite.config, code), messages });
}

/** 改了站点配置里几项的样例站点（例如填了联系邮箱、开了年龄确认）。 */
export function testI18nWithSite(overrides: Partial<SiteSpec["site"]>, code = "en"): I18n {
  const site = createSiteModel(withTermSlugs({ ...testSpec, site: { ...testSpec.site, ...overrides } }));
  const messages = mergeMessages(templateMessages as MessageTree, testSiteMessages);
  return createI18n({ site, locale: localeByCode(site.config, code), messages });
}

/** 定了正式域名的样例站点：完整网址、站点地图、数据文件的测试用。 */
export function testI18nAt(origin: string, code = "en"): I18n {
  return testI18nWithSite({ origin }, code);
}
