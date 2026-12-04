// One aquarium unit (U) is ten CSS pixels.
const U = 10;

function wrapX(x, width) {
  if (width <= 0) return 0;
  if (x >= 0 && x < width) return x;
  return ((x % width) + width) % width;
}

// Keep adjacent ASCII characters with the same ink in a single text run.
function appendGlyphRuns(parent, text, colorAt) {
  let start = 0;
  while (start < text.length) {
    const color = colorAt(text[start], start);
    let end = start + 1;
    while (end < text.length && colorAt(text[end], end) === color) end++;
    const run = document.createElement('span');
    if (color) run.style.color = color;
    run.textContent = text.slice(start, end);
    parent.append(run);
    start = end;
  }
}

function mountSprite(el, parent, ...copies) {
  const sprite = document.createElement('div');
  sprite.className = 'wrapped-sprite';
  sprite.append(el, ...copies);
  parent.append(sprite);
  return sprite;
}

function mountWrappedSprite(el, parent) {
  const left = el.cloneNode(true);
  const right = el.cloneNode(true);
  left.setAttribute('aria-hidden', 'true');
  right.setAttribute('aria-hidden', 'true');
  // Attach all three drawings together so their CSS animations start in sync.
  return mountSprite(el, parent, left, right);
}

function fishExtent(sprite) {
  const center = sprite.getBoundingClientRect().left;
  const body = sprite.firstElementChild;
  let { left, right } = body.getBoundingClientRect();
  for (const part of body.children) {
    const box = part.getBoundingClientRect();
    left = Math.min(left, box.left);
    right = Math.max(right, box.right);
  }
  const scale = FishWorld.camera?.scale ?? 1;
  return { left: (left - center) / scale, right: (right - center) / scale };
}

function fishPose(fish) {
  if (fish.facing !== undefined) return [fish.facing, fish.pitch * Math.PI / 180, fish.species.facesLeft ? -1 : 1];
  if (fish.direction !== undefined) return [Math.cos(fish.direction) < 0 ? -1 : 1, fish.pitch, 1];
  if (fish.tailPhase !== undefined) return [Math.cos(fish.heading) < 0 ? 1 : -1, fish.pitch, 1];
  return [Math.cos(fish.heading) < 0 ? -1 : 1, 20 * Math.PI / 180 * Math.sin(fish.heading), 1];
}

function drawFishPose(fish, previousPitch, previousPhase, progress = 1) {
  const [face, pitch, mirror] = fishPose(fish);
  fish.drawPitch = previousPitch === undefined ? pitch : previousPitch + (pitch - previousPitch) * progress;
  const phase = fish.tailPhase ?? fish.finPhase;
  fish.drawPhase = previousPhase === undefined ? phase : previousPhase + wrapX(phase - previousPhase, 2 * Math.PI) * progress;
  if (fish.art) return;
  fish.el.style.setProperty('--fish-pose',
    `translate(-50%, -50%) scaleX(${face}) rotate(${fish.drawPitch}rad) scaleX(${mirror})`);
  if (fish.tailPhase !== undefined) fish.el.style.setProperty('--tail-swing', Math.sin(fish.drawPhase));
  if (fish.finPhase !== undefined) fish.body.style.setProperty('--fin-swing', Math.sin(fish.drawPhase));
}

function drawFishAt(fish, x, y, z = Depth.zOf(fish)) {
  fish.drawX = x;
  fish.drawY = y;
  fish.drawZ = z;
  const point = TankView.forSize().point(x, y, z);
  fish.screenX = point.x;
  fish.screenY = point.y;
  Depth.sortAt(fish, point.along);
  if (fish.batched) return;
  fish.el.style.transform = 'translate3d(' + fish.screenX.toFixed(2) + 'px,' + fish.screenY.toFixed(2) + 'px,0)';
}

function renderFishPosition(fish, width, height = innerHeight) {
  const sprite = fish.el;
  if (fish.x < 0 || fish.x >= width) {
    const { left, right } = fish.art ? FishCanvas.extent(fish) : fish.edgeBounds ?? fishExtent(sprite);
    const start = -right;
    const end = width - left;
    if (fish.x < start || fish.x >= end) {
      // Move any distance traveled past the exit to the opposite entrance.
      fish.crossing = { start, length: end - start };
      fish.x = start + wrapX(fish.x - start, end - start);
    }
  }
  if (fish.fromX === undefined || fish.constructor.usesSeparationGrid) drawFishAt(fish, fish.x, fish.y);
  // Water absorbs more light farther below the surface.
  const submersion = Math.max(0, Math.min(1, fish.y / Math.max(1, height)));
  const light = Math.round(103 - 17 * submersion + 42*(fish.kelpGlow || 0));
  if (fish.waterLight !== light) {
    fish.waterLight = light;
    if (!fish.batched) sprite.style.setProperty('--water-light', light / 100);
  }
}

function wrappedDelta(dx, width = innerWidth) {
  if (Math.abs(dx) <= width / 2) return dx;
  return wrapX(dx + width / 2, width) - width / 2;
}

// Shared size, schooling and habitat preferences for aquarium fish.
class FishTraits {
  static escapeDirections = Array.from({ length: 16 }, (_, i) => {
    const angle = i * Math.PI / 8;
    return [Math.cos(angle), Math.sin(angle)];
  });
  static pauseSpeedRatio = 0.15;
  static baseClearance = 2.6 * U;
  // Distances in resting body lengths, calibrated against the 34px sardine.
  static schooling = { perception: 7, separation: 1.5, merge: 60 / 34,
    neighbors: 7, viewCosine: Math.cos(150 * Math.PI / 180),
    separationWeight: 5, alignmentWeight: 1.6, cohesionWeight: 1.4,
  };

  static sizeSchool(fish, length) {
    if (!fish.traits.tags.includes('schooling') || !length) return;
    fish.schooling = {
      perception: length * this.schooling.perception,
      separation: length * this.schooling.separation,
      merge: length * this.schooling.merge,
    };
  }

  static flock(fish, others, width, forwardX = fish.seenVX, forwardY = fish.seenVY) {
    const see = fish.schooling.perception;
    const sep = fish.schooling.separation;
    const nearby = [];
    let sepX = 0, sepY = 0, pressure = 0, ahead = 0;
    for (const other of others) {
      if (other === fish || other.speciesKey !== fish.speciesKey) continue;
      let dx = (other.seenX ?? other.x) - (fish.seenX ?? fish.x);
      if (dx > width / 2) dx -= width;
      else if (dx < -width / 2) dx += width;
      let dy = (other.seenY ?? other.y) - (fish.seenY ?? fish.y);
      const dz = (other.seenZ ?? Depth.zOf(other)) - (fish.seenZ ?? Depth.zOf(fish));
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > see * see) continue;
      let dist = Math.sqrt(d2);
      // Exact overlaps need opposite escape vectors, not a skipped neighbor.
      if (dist < 0.001) {
        const angle = ((Math.min(fish.smallFishId, other.smallFishId) * 97 + Math.max(fish.smallFishId, other.smallFishId) * 31) % 360) * Math.PI / 180;
        const sign = fish.smallFishId < other.smallFishId ? 1 : -1;
        dx = Math.cos(angle) * 0.001 * sign;
        dy = Math.sin(angle) * 0.001 * sign;
        dist = 0.001;
      }
      const nx = dx / dist, ny = dy / dist;
      const front = nx * forwardX + ny * forwardY;
      if (!fish.spacingSuspended && dist < sep) {
        const strength = (1 - dist / sep) ** 2;
        sepX -= nx * strength;
        sepY -= ny * strength;
        pressure = Math.max(pressure, strength);
        // Slow for fish ahead, not for a neighbor behind or alongside.
        ahead = Math.max(ahead, strength * Math.max(0, front));
      }
      // 300-degree view; separation still covers the blind spot.
      if (other.group !== fish.group || front < FishTraits.schooling.viewCosine) continue;
      const neighbor = { other, dx, dy, dist };
      let index = 0;
      while (index < nearby.length && nearby[index].dist <= dist) index++;
      nearby.splice(index, 0, neighbor);
      if (nearby.length > FishTraits.schooling.neighbors) nearby.pop();
    }
    let sx = forwardX, sy = forwardY;
    const separationSize = Math.hypot(sepX, sepY);
    if (separationSize > 0) {
      const scale = FishTraits.schooling.separationWeight / Math.max(1, separationSize);
      sx += sepX * scale;
      sy += sepY * scale;
    }
    let aliX = 0, aliY = 0, cohX = 0, cohY = 0, schoolZ = 0, speed = 0, weight = 0;
    for (const n of nearby) {
      // Fade at the perception boundary to avoid abrupt neighbor changes.
      const w = (1 - n.dist / see) ** 2;
      const other = n.other;
      const moving = other.vx !== undefined;
      const magnitude = moving ? Math.hypot(other.vx, other.vy) || 1 : 1;
      const vx = other.seenVX ?? (moving ? other.vx / magnitude : Math.cos(other.heading));
      const vy = other.seenVY ?? (moving ? other.vy / magnitude : Math.sin(other.heading));
      aliX += vx * w;
      aliY += vy * w;
      cohX += n.dx * w;
      cohY += n.dy * w;
      schoolZ += (other.seenZ ?? Depth.zOf(other)) * w;
      speed += (n.other.seenSpeed ?? n.other.speed) * w;
      weight += w;
    }
    const leader = fish.group?.mergeLeader ?? fish.group?.values().next().value;
    fish.schoolZ = weight > 0 && fish !== leader ? schoolZ / weight : undefined;
    if (weight > 0) {
      const social = 1 - pressure;
      sx += aliX / weight * FishTraits.schooling.alignmentWeight * social;
      sy += aliY / weight * FishTraits.schooling.alignmentWeight * social;
      // Cohesion tends to zero near the center instead of constantly pulling.
      sx += cohX / weight / see * FishTraits.schooling.cohesionWeight * social;
      sy += cohY / weight / see * FishTraits.schooling.cohesionWeight * social;
    }
    const steering = { x: sx, y: sy, count: nearby.length, pressure, ahead,
      speed: weight > 0 ? speed / weight : fish.cruise ?? fish.traits.cruise ?? fish.constructor.cruise };
    fish.adjustSchoolFormation?.(steering, nearby, width);
    return steering;
  }
  static mediumFish = { tags: ['medium-fish'], clickImpulse: .5, clearance: 7 * U, otherMediumClearance: 5 * U };
  static largeFish = { tags: ['large-fish', 'solitary'], clickImpulse: .2, immuneToPuffer: true, clearance: 20 * U };
  static smallFish = { largeFishClearance: 10 * U };
  static reefSeeking = { sight: 300, migrationChance: 0.05 };

  static sardine = {
    tags: ['small-fish', 'schooling'], groupLimit: 50,
    cruise: 9.52 * U, acceleration: 142.8 * U, braking: 27.2 * U,
  };
  static clownfish = {
    tags: ['small-fish', 'schooling', 'reef-seeking', 'plant-seeking'], groupLimit: 4,
    cruise: 26, migrationSpeed: 52, speedResponse: 8, minHeightFraction: .72, bottomBand: 110,
  };
  static porcupinefish = {
    tags: ['small-fish', 'solitary', 'plant-seeking'], immuneToPuffer: true, clearance: 6.7125 * U, inflateRadius: 2.2375 * U, repelRadius: 4.475 * U,
    cruise: 14, migrationSpeed: 34, escapeSpeed: 31, acceleration: 9, escapeAcceleration: 28,
    minHeightFraction: .3,
  };

  static apply(fish, speciesKey, profile, el) {
    fish.speciesKey = speciesKey;
    fish.traits = { baseClearance: FishTraits.baseClearance, ...profile };
    el.className = [speciesKey, ...profile.tags].join(' ');
  }

  // Look for reachable clear water within two clearance radii.
  static smallFishDistanceFrom(large) {
    return large.traits.smallFishDistance ?? FishTraits.smallFish.largeFishClearance;
  }

  static clearanceFrom(fish, other) {
    if (other.traits.tags.includes('large-fish')) return fish.traits.clearance;
    if (!fish.traits.tags.includes('medium-fish') || !other.traits.tags.includes('medium-fish')) return 0;
    return fish.speciesKey === other.speciesKey ? fish.traits.baseClearance : fish.traits.otherMediumClearance;
  }

  static maxClearance(fish) {
    return Math.max(fish.traits.clearance, fish.traits.otherMediumClearance ?? 0, fish.traits.baseClearance);
  }

  static spacingTrapped(fish, width, minY, maxY) {
    const small = fish.traits.tags.includes('small-fish');
    const maxRadius = Math.max(fish.schooling?.separation ?? 0, small
      ? Math.max(FishTraits.smallFish.largeFishClearance, fish.traits.clearance ?? 0)
      : FishTraits.maxClearance(fish));
    const reach = 2 * maxRadius;
    const nearby = [];
    let crowded = false, avoidZ = 0;
    for (const other of FishWorld.around(fish, reach + maxRadius)) {
      if (other === fish) continue;
      const otherLarge = other.traits.tags.includes('large-fish');
      if (small && other.traits.tags.includes('medium-fish')) continue;
      let radius = !small ? FishTraits.clearanceFrom(fish, other) : otherLarge ? FishTraits.smallFishDistanceFrom(other)
        : fish.constructor.usesSeparationGrid && other.constructor === fish.constructor ? fish.schooling.separation
        : fish.speciesKey === other.speciesKey && fish.traits.peerClearance ? fish.traits.peerClearance
        : fish.traits.clearance ?? fish.traits.baseClearance;
      if (fish.schooling && fish.group === other.group && fish.speciesKey === other.speciesKey) {
        radius = Math.max(radius, fish.schooling.separation);
      }
      if (!radius) continue;
      const dx = wrappedDelta(other.x - fish.x, width), dy = other.y - fish.y;
      const dz = Depth.dz(fish, other);
      const distance2 = dx * dx + dy * dy + dz * dz;
      if (distance2 > (reach + radius) ** 2) continue;
      if (distance2 < radius * radius) {
        crowded = true;
        const distance = Math.sqrt(distance2);
        if (distance) avoidZ += dz / distance * (1 - distance / radius);
      }
      if (Math.abs(dz) < radius) nearby.push({ dx, dy, radius2: radius * radius - dz * dz });
    }
    fish.avoidZ = Math.max(-1, Math.min(1, avoidZ));
    if (!crowded) return false;
    for (const [ux, uy] of FishTraits.escapeDirections) {
      for (let step = 1; step <= 8; step++) {
        const x = reach * step / 8 * ux, y = reach * step / 8 * uy;
        if (fish.y + y < minY || fish.y + y > maxY || fish.blocked?.(fish.x + x, fish.y + y)) break;
        const clear = nearby.every(n => {
          const dx = wrappedDelta(x - n.dx, width), dy = y - n.dy;
          return dx * dx + dy * dy >= n.radius2;
        });
        if (clear) return false;
      }
    }
    return true;
  }

  static escapeHeading(fish, proposed, escaping, now) {
    if (Math.round(now) < fish.escapeHeadingUntil) return fish.heldEscapeHeading;
    if (escaping) {
      fish.heldEscapeHeading = proposed;
      fish.escapeHeadingUntil = Math.round(now) + (fish.traits.tags.includes('large-fish') ? 900 : 300);
    }
    return proposed;
  }

  static clearanceEscape(fish) {
    let strongest = 0, threat = null, away = 0;
    for (const other of FishWorld.around(fish, FishTraits.maxClearance(fish))) {
      if (other === fish) continue;
      const clearance = FishTraits.clearanceFrom(fish, other);
      if (!clearance) continue;
      const dx = wrappedDelta(fish.x - other.x), dy = fish.y - other.y;
      const distance = Math.hypot(dx, dy, Depth.dz(fish, other));
      const pressure = 1 - distance / clearance;
      if (pressure <= strongest) continue;
      strongest = pressure;
      threat = other;
      away = distance ? Math.atan2(dy, dx) : fish.smallFishId < other.smallFishId ? 0 : Math.PI;
    }
    if (!threat) return null;
    let best = -Infinity, heading = away;
    for (let i = 0; i < 8; i++) {
      const angle = away + i * Math.PI / 4;
      const x = fish.x + 24 * Math.cos(angle), y = fish.y + 24 * Math.sin(angle);
      if (fish.blocked(x, y)) continue;
      const distance = Math.hypot(wrappedDelta(x - threat.x), y - threat.y, Depth.dz(fish, threat));
      if (distance > best) { best = distance; heading = angle; }
    }
    return heading;
  }

  static canJoin(fish, member, count = 1) {
    return fish.traits.tags.includes('schooling') && fish.speciesKey === member.speciesKey
      && member.group.size + count <= member.traits.groupLimit;
  }

  static join(fish, nearest) {
    if (!FishTraits.canJoin(fish, nearest)) return false;
    fish.group?.delete(fish);
    fish.group = nearest.group;
    fish.group.add(fish);
    fish.goalZ = Depth.zOf(nearest);
    return true;
  }

  static schoolLeader(group, width) {
    if (!group || group.size < 2) return null;
    if (group.has(group.mergeLeader)) return group.mergeLeader;
    const first = group.values().next().value;
    return first.selectSchoolLeader?.(width) ?? first;
  }

  static mergeSchools(width) {
    const groups = new Set();
    const leaders = new Set();
    for (const fish of FishWorld.fish) {
      const group = fish.group;
      if (!group || group.size < 2 || groups.has(group) || !fish.traits.tags.includes('schooling')) continue;
      groups.add(group);
      if (group.size <= fish.traits.groupLimit - 2) leaders.add(FishTraits.schoolLeader(group, width));
    }

    for (const leader of leaders) {
      for (const other of FishWorld.around(leader, leader.schooling.merge)) {
        if (other === leader || !leaders.has(other) || !FishTraits.canJoin(leader, other, leader.group.size)) continue;
        const winner = Math.random() < .5 ? leader : other;
        const incoming = winner === leader ? other.group : leader.group;
        for (const member of incoming) FishTraits.join(member, winner);
        winner.group.mergeLeader = winner;
        winner.onSchoolMerged?.(incoming);
        leaders.delete(leader);
        leaders.delete(other);
        break;
      }
    }
  }

  static *visibleHabitats(fish) {
    const reefs = fish.traits.tags.includes('reef-seeking');
    const plants = fish.traits.tags.includes('plant-seeking');
    for (const cluster of fish.habitats) {
      if (!cluster.groupCapacity || !(cluster.preferredHabitat ? reefs : plants)) continue;
      const box = cluster.box();
      const distance = Depth.boxDistance(fish, cluster, box);
      if (distance <= FishTraits.reefSeeking.sight) yield { cluster, box, distance };
    }
  }
}
