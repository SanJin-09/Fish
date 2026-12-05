import {query} from './registry.mjs';

// Hand-placed studies on one test outcrop. Coordinates in standard crown widths.
// Start at the central crown, continue into the left spur, then the rear ridge.
const layout=[
  ['standard',0,0,0],['juvenile',.58,.14,45],
  ['core',-.98,-.02,0],['transition',.84,-.46,180],['edge',-.79,.59,0],['juvenile',-.25,.43,45],
  ['standard',.33,-.83,90],
  ['core',1.68,-.66,45],['transition',-1.88,-.27,180],['standard',-2.59,-.45,315],
  ['edge',-2.88,.08,0],['juvenile',1.11,.02,0],['edge',2.51,-.52,180],['transition',1.30,-1.35,90],
  ['juvenile',-.43,-.65,90],['edge',.38,-1.47,270],
  ['core',-1.21,-1.35,90],['standard',-2.18,-1.31,135],['transition',-1.75,-1.99,225],
  ['juvenile',-2.67,-1.03,0],['edge',-2.44,-2.05,45],['standard',-.66,-2.19,90],
  ['transition',.11,-2.30,225],['edge',-.96,-2.85,0],['core',1.03,-2.48,135],
  ['standard',2.0,-2.07,0],['juvenile',2.11,-1.43,315],['edge',2.60,-2.21,135],['edge',1.20,-3.24,180]
];
// Broad brain-coral root pads need more clearance at these specific joins.
const brainOffsets={"6": [-0.16, -0.12], "7": [0.04, -0.08], "8": [-0.16, -0.08], "9": [-0.32, 0.0], "12": [0.08, 0.0], "13": [-0.4, -0.08], "15": [0.08, -0.12], "18": [-0.28, -0.12], "20": [-0.08, 0.0], "24": [0.0, -0.04]};
export function composition(species,size) {
  const width=query({speciesId:species,role:'standard'})[0].worldWidth;
  const counts={};
  return layout.slice(0,{S:2,M:7,L:16,XL:29}[size]).map(([role,x,z,yaw],site)=>{
    if(species==='brain' && brainOffsets[site]){x+=brainOffsets[site][0];z+=brainOffsets[site][1];}
    const variants=query({speciesId:species,role});
    const index=counts[role]||0;counts[role]=index+1;
    return {asset:variants[index%variants.length],x:x*width,z:z*width,yaw};
  });
}
