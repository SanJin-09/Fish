// Rest length is the snout-to-posterior-trunk distance. Local +Y is dorsal.
// The grouper catalogue supplies an appearance and behaviour, but no binomial.
const GrouperShape = {
  key: 'grouper', length: 1.22, pivot: .53, focusSpan: .98,
  sections: [
    [0,.034,.047,-.052], [.045,.089,.083,-.043], [.105,.150,.114,-.023],
    [.185,.194,.143,-.006], [.29,.218,.150,.009], [.40,.222,.145,.012],
    [.53,.208,.130,.009], [.65,.176,.110,.003], [.77,.130,.080,-.003],
    [.865,.085,.055,-.011], [.935,.060,.042,-.013], [1,.056,.036,-.011]
  ],
  fins: [],
  fans: [
    medianFin('dorsal',[.53,.174], [
      [-.326,-.032],[-.271,.104],[-.242,.058],[-.213,.121],[-.179,.076],
      [-.152,.130],[-.116,.080],[-.082,.126],[-.046,.071],[-.008,.112],
      [.031,.058],[.101,.094],[.186,.072],[.273,.021],[.324,-.051],[.258,-.098]
    ],.010),
    medianFin('anal',[.72,-.112], [[-.113,-.037],[-.067,-.104],[.032,-.112],
      [.113,-.075],[.167,-.009],[.101,.030]],.014),
    medianFin('tail',[1,-.011], [[-.019,.039],[.068,.101],[.145,.134],[.192,.116],
      [.217,.056],[.220,-.034],[.195,-.104],[.149,-.128],[.069,-.100],[-.019,-.043]],.040,'tail'),
    ...pairedFins('pectoral',[.295,-.028,.143], [[.001,.036,.012],[.077,.057,.069],
      [.166,.022,.131],[.185,-.042,.132],[.148,-.095,.102],[.068,-.092,.043],[.012,-.043,.009]],.085,'pectoral'),
    ...pairedFins('pelvic',[.34,-.158,.075], [[-.009,-.025,.011],[.057,-.092,.045],
      [.116,-.102,.054],[.145,-.071,.050],[.063,-.011,.012]],.036)
  ],
  colors: {
    back:[118,96,72], side:[165,140,96], belly:[211,191,146], bar:[116,91,64],
    spot:[86,71,58], lip:[91,76,63], fin:[155,125,85], finRim:[103,87,69],
    pectoral:[166,137,97], tail:[142,116,83], iris:[200,171,105], eye:[39,34,29], gill:[119,94,66]
  },
  surfaceMaterial(s,h,base,lod) {
    if (s<.218 && Math.abs(h-(-.04+1.35*s)) < .080-.18*s) return 'lip';
    const column=s*5.4+.19*h+.14*Math.sin(6*h+8*s);
    const bar=column-Math.floor(column);
    if (s>.18 && h>-.52 && bar<.32+.12*h) return 'bar';
    if (lod<3) {
      const x=s*14+.36*Math.sin(6*h+13*s), row=h*3.6+.45*Math.sin(13*s-2*h);
      const u=x-Math.floor(x)-.32, v=row-Math.floor(row)-.48;
      if (u*u+v*v<.046 && h>-.65) return 'spot';
    }
    return base;
  },
  eye:{x:.165,y:.079,z:.120,rx:.023,ry:.025},
  operculum:[[.235,.103,.126],[.322,.006,.151],[.219,-.104,.119]], conformDetails:true,
  amplitude:.057, exponent:2.7, wave:4.55, idleFrequency:.7, frequency:1.2, velocityResponse:12,
  skyFill:.23, overviewStride:2, keepTailOutline:true, projectedArea:[.102,.25], stampOffsets:4, lodThresholds:[2600,1200,20,4]
};

const MahiMahiShape = {
  key:'mahi-mahi', length:1.265, pivot:.55, focusSpan:1,
  sections:[
    [0,.029,.025,-.049],[.023,.090,.043,-.031],[.057,.152,.061,.011],
    [.104,.185,.077,.035],[.18,.189,.085,.043],[.27,.182,.088,.042],
    [.39,.167,.083,.032],[.51,.141,.069,.024],[.635,.115,.055,.015],
    [.75,.083,.040,.005],[.855,.045,.026,-.002],[.94,.025,.017,-.006],[1,.023,.015,-.006]
  ],
  fins:[],
  fans:[
    medianFin('dorsal',[.48,.123], [[-.423,.027],[-.377,.139],[-.292,.196],
      [-.224,.176],[-.12,.149],[.012,.113],[.15,.075],[.28,.031],[.397,-.047],
      [.471,-.094],[.414,-.111],[.18,-.030]],.009,'sail'),
    medianFin('anal',[.718,-.061], [[-.178,-.055],[-.122,-.104],[.006,-.079],
      [.123,-.04],[.205,.029],[.138,.034]],.011,'anal'),
    medianFin('tail',[1,-.006], [[-.012,.016],[.051,.053],[.174,.196],[.265,.237],
      [.217,.134],[.103,0],[.215,-.137],[.259,-.228],[.175,-.190],[.050,-.056],[-.012,-.016]],.060,'tail'),
    ...pairedFins('pectoral',[.216,-.020,.077], [[.007,.027,.009],[.090,.018,.058],
      [.207,-.032,.097],[.189,-.054,.086],[.068,-.055,.029]],.056,'pectoral'),
    ...pairedFins('pelvic',[.236,-.121,.031], [[.006,-.032,.005],[.115,-.107,.049],
      [.149,-.108,.052],[.083,-.031,.024],[.038,-.006,.010]],.034,'anal')
  ],
  colors:{
    back:[29,112,145], side:[113,182,77], belly:[231,203,54], gold:[200,197,65],
    spot:[33,105,184], sail:[32,96,160], fin:[111,159,81], finRim:[62,121,145],
    anal:[180,176,49], pectoral:[70,142,123], tail:[235,200,57], eye:[24,38,46],
    iris:[203,189,93], gill:[62,124,112]
  },
  surfaceMaterial(s,h,base,lod) {
    if (h>-.52 && h<.72 && s>.095 && s<.88 && lod<3) {
      const x=s*12.5+.31*Math.sin(5*h+17*s), y=h*3.1+.43*Math.sin(18*s);
      const u=x%1-.45, v=y-Math.floor(y)-.5;
      if (u*u+v*v < .034) return 'spot';
    }
    if (h<-.58) return 'belly';
    if (h<-.21+.06*s) return 'gold';
    return base;
  },
  eye:{x:.098,y:.017,z:.071,rx:.019,ry:.021},
  operculum:[[.167,.085,.081],[.235,.002,.087],[.181,-.082,.073]], conformDetails:true,
  amplitude:.088, exponent:2.6, wave:5.25, idleFrequency:1.8, frequency:1.8+190.4/120, velocityResponse:15,
  skyFill:.23, overviewStride:2, keepTailOutline:true, projectedArea:[.066,.230], lodThresholds:[1950,1050,18,5]
};

// Adult Mola: the scalloped clavus closes the posterior outline. Pelvic fins
// and a true caudal fin are absent. Opposed drive fins sweep to the same side.
const SunfishShape = {
  key:'sunfish', length:1.083, pivot:.53, displayScale:2, focusSpan:.65,
  sections:[
    [0,.037,.033,-.015],[.043,.087,.057,-.010],[.089,.188,.089,.004],
    [.162,.265,.115,.017],[.255,.333,.133,.023],[.379,.379,.149,.027],
    [.505,.396,.154,.020],[.622,.383,.147,.012],[.732,.354,.131,.003],
    [.829,.321,.106,-.004],[.902,.290,.076,-.009],[.958,.252,.048,-.010],
    [1,.180,.022,-.008]
  ],
  fins:[],
  fans:[
    {...medianFin('dorsal',[.721,.280], [[-.178,.031],[-.104,.106],[-.039,.263],
      [.061,.431],[.101,.453],[.105,.372],[.097,.211],[.138,.072],[.157,-.035]],0), strokeDirection:1, halfThickness:.023, silhouette:true},
    {...medianFin('anal',[.721,-.270], [[-.158,-.028],[-.091,-.121],[-.015,-.291],
      [.079,-.422],[.111,-.430],[.109,-.334],[.111,-.178],[.151,-.059],[.157,.025]],0), strokeDirection:-1, halfThickness:.022, silhouette:true},
    {...medianFin('clavus',[.954,-.008], [[-.058,.276],[.012,.276],[.075,.233],
      [.063,.192],[.102,.151],[.086,.109],[.124,.054],[.106,.010],[.129,-.039],
      [.104,-.086],[.112,-.135],[.075,-.176],[.079,-.210],[.012,-.261],[-.051,-.275]],.012,'clavus'),
      axis:'lateral',silhouette:true},
    ...pairedFins('pectoral',[.383,-.015,.145], [[-.006,.027,.006],[.034,.051,.051],
      [.093,.047,.086],[.127,.007,.100],[.107,-.038,.085],[.043,-.046,.037]],.070,'pectoral')
  ],
  colors:{
    back:[71,94,105],side:[101,129,140],belly:[166,190,193],mottle:[122,146,151],
    lip:[62,76,82],fin:[69,90,100],finRim:[95,117,124],clavus:[118,138,142],
    pectoral:[68,89,99],eye:[35,51,61],iris:[178,183,166],gill:[57,77,86]
  },
  surfaceMaterial(s,h,base) {
    if (s<.059 && Math.abs(h+.11)<.13) return 'lip';
    if (s>.14 && s<.91 && h>-.52 && h<.76) {
      const wash=Math.sin(17*s+5*h)+.64*Math.sin(39*s-7*h)+.44*Math.sin(18*s+9*h);
      if (wash>1.06) return 'mottle';
    }
    return base;
  },
  eye:{x:.154,y:.085,z:.102,rx:.022,ry:.025},
  operculum:[[.320,.047,.130],[.305,.009,.139],[.329,-.048,.132]], conformDetails:true,
  amplitude:.007, exponent:2.7, wave:3.6, turnBend:.022, strokeAngle:.54,
  idleFrequency:2.4, frequency:3.2, velocityResponse:8,
  skyFill:.27, overviewStride:2, projectedArea:[.18,.70], lodThresholds:[9600,5800,22,5]
};
