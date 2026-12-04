// Local +X runs from mouth to caudal peduncle, +Y dorsal, ±Z flanks.
// Fan outline offsets encode the chord, sweep and rotation relative to the root.
function tangFan(name, root, outline, flutter, material = 'fin', axis = 'vertical') {
  return { name, root, outline, flutter, material, axis };
}

function medianFin(name, root, points, flutter, material) {
  return tangFan(name, [...root, 0], points.map(([x,y]) => [x,y,0]), flutter,
    material, name === 'tail' ? 'lateral' : 'vertical');
}

function tangPairedFins(pectoral, pelvic, reach) {
  return [-1,1].flatMap(side => [
    tangFan('pectoral', [pectoral[0], pectoral[1], side * pectoral[2]],
      [[.018,.026,.018],[.105,.035,reach],[.167,-.018,reach*1.16],
       [.135,-.075,reach*.82],[.055,-.069,.028],[.006,-.02,.004]]
        .map(([x,y,z]) => [x,y,side*z]), .105, 'pectoral'),
    tangFan('pelvic', [pelvic[0],pelvic[1],side*pelvic[2]],
      [[.018,-.055,side*.01],[.102,-.093,side*.036],[.08,-.034,side*.024],
       [.035,-.008,side*.009]], .021)
  ]);
}

const BlueTangShape = {
  key: 'blue-tang', length: 1.245, pivot: .56,
  overviewStride:2, lodThresholds:[200,70,15,5],
  skyFill:.24, velocityResponse:12,
  projectedArea: [.065,.39], amplitude: .063, exponent: 2.8, wave: 4.55, frequency: 2.25,
  sections: [
    [0,.029,.023,-.042],[.055,.090,.045,-.024],[.13,.160,.067,-.002],
    [.22,.220,.086,.012],[.32,.255,.096,.021],[.45,.265,.097,.025],
    [.58,.245,.089,.021],[.71,.196,.073,.012],[.82,.128,.05,.002],
    [.90,.071,.033,-.004],[.96,.046,.026,-.007],[1,.043,.023,-.006]
  ],
  colors: {
    back:[43,86,203], side:[52,121,250], belly:[85,153,245],
    palette:[30,44,97], tail:[255,223,40], fin:[47,96,207],
    finRim:[33,57,116], pectoral:[57,126,209], iris:[161,191,203], eye:[20,28,53], gill:[50,89,162]
  },
  // Painted on both flanks in rest coordinates. The oval window stays inside
  // the broad dark palette as the silhouette foreshortens or the spine bends.
  surfaceMaterial(s, h, base) {
    if (s > .91 + .075 * Math.abs(h)) return 'tail';
    const t = (s-.52)/.43;
    const bottom = .53 - .79*(1-t*t) - .43*t;
    const top = .85 - .43*t*t - .18*t;
    if (s>.095 && h>bottom && h<top &&
        ((s-.45)/.187)**2 + ((h-.38)/.217)**2 > 1) return 'palette';
    return base;
  },
  fins: [],
  fans: [
    medianFin('dorsal',[.49,.215], [[-.35,-.072],[-.27,.043],[-.14,.107],
      [.02,.115],[.19,.071],[.32,-.002],[.41,-.105],[.35,-.14]],.006),
    medianFin('anal',[.64,-.158], [[-.23,-.042],[-.13,-.104],[.025,-.096],
      [.19,-.045],[.267,.043],[.20,.072]],.008),
    medianFin('tail',[1,-.006], [[-.014,.037],[.103,.103],[.245,.165],
      [.194,.068],[.174,0],[.194,-.068],[.245,-.164],[.084,-.083],[-.014,-.038]],.038,'tail'),
    ...tangPairedFins([.28,-.012,.09],[.32,-.19,.046],.093)
  ],
  conformDetails:true,
  eye:{x:.146,y:.065,z:.068,rx:.030,ry:.033},
  operculum:[[.214,.051,.085],[.246,-.032,.091],[.213,-.10,.075]]
};

const YellowTangShape = {
  key:'yellow-tang', length:1.196, pivot:.53,
  overviewStride:2, lodThresholds:[200,70,15,5],
  skyFill:.24, velocityResponse:12,
  projectedArea:[.079,.485], amplitude:.050, exponent:2.95, wave:4.15, frequency:2.48,
  sections:[
    [0,.029,.019,-.061],[.068,.052,.031,-.053],[.134,.076,.039,-.034],
    [.20,.156,.059,.003],[.28,.219,.073,.027],[.39,.257,.085,.044],
    [.51,.267,.089,.04],[.63,.239,.079,.027],[.75,.182,.061,.01],
    [.84,.111,.043,-.003],[.915,.061,.03,-.010],[.965,.043,.023,-.011],[1,.044,.02,-.01]
  ],
  colors:{
    back:[239,194,32],side:[255,223,40],belly:[255,231,90], blade:[247,243,201],
    fin:[244,209,48],finRim:[222,173,40],pectoral:[244,214,90],
    tail:[251,221,62],iris:[218,177,57],eye:[60,48,23],gill:[186,147,37]
  },
  surfaceMaterial(s,h,base) {
    return ((s-.90)/.054)**2 + ((h-.12)/.22)**2 < 1 ? 'blade' : base;
  },
  fins:[],
  fans:[
    medianFin('dorsal',[.51,.214], [[-.329,-.086],[-.255,.070],[-.147,.161],
      [-.048,.196],[.104,.169],[.233,.095],[.337,-.014],[.392,-.112],[.31,-.139]],.006),
    medianFin('anal',[.56,-.16], [[-.245,-.032],[-.172,-.121],[-.057,-.18],
      [.128,-.158],[.251,-.085],[.331,.031],[.265,.07]],.008),
    medianFin('tail',[1,-.01], [[-.012,.037],[.068,.077],[.184,.133],
      [.196,.078],[.182,.007],[.194,-.078],[.18,-.129],[.06,-.073],[-.012,-.037]],.030,'tail'),
    ...tangPairedFins([.31,-.025,.073],[.335,-.157,.046],.108)
  ],
  conformDetails:true,
  eye:{x:.203,y:.068,z:.057,rx:.028,ry:.031},
  operculum:[[.265,.064,.073],[.297,-.032,.075],[.252,-.091,.063]]
};
