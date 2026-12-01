// Sardines already separate from their own species through their spatial grid.
class SmallFish {
  static populations = new Map();
  static nextId = 0;

  static repel(x, y, radius, source = null) {
    const now = performance.now();
    for (const fish of FishWorld.near(x, y, radius)) {
      if (fish === source || (source && fish.traits.immuneToPuffer)) continue;
      const dx = wrappedDelta(fish.x - x);
      const dy = fish.y - y;
      const distance = Math.hypot(dx, dy);
      if (distance > radius) continue;
      const angle = distance ? Math.atan2(dy, dx) : fish.smallFishId * 2.4;
      const kick = (150 + 210 * (1 - distance / radius)) * (source ? 1 : fish.traits.clickImpulse ?? 1);
      fish.pushX = Math.cos(angle) * kick;
      fish.pushY = Math.sin(angle) * kick;
      if (!source) {
        fish.escapeHeadingUntil = 0;
        fish.turnAway(FishTraits.escapeHeading(fish, angle, true, now), now);
        fish.inflate?.(now);
      }
    }
  }

  static applyPush(fish, dt) {
    if (!fish.pushX && !fish.pushY) return;
    const decay = Math.exp(-5 * dt);
    fish.x += fish.pushX * (1 - decay) / 5;
    fish.y += fish.pushY * (1 - decay) / 5;
    fish.pushX *= decay;
    fish.pushY *= decay;
    if (Math.hypot(fish.pushX, fish.pushY) < 1) fish.pushX = fish.pushY = 0;
  }

  static drawSpecies(el, species, animated = true) {
    el.dataset.species = species.key;
    if (species.draw && animated) species.draw(el);
    else SmallFish.drawBody(el, species.glyph, animated);
  }

  static bodyWaveDelay(index, phase) {
    const lag = Math.min(index, 2) * .02 + Math.max(0, index - 2) * .12;
    return -(((phase - lag) % 2.2 + 2.2) % 2.2) + 's';
  }

  static drawBody(el, glyph, animated = true) {
    const phase = animated ? Math.random() * 2.2 : 0;
    for (const [index, char] of [...glyph].entries()) {
      const part = document.createElement('span');
      part.textContent = char;
      if (animated) {
        part.style.animationDelay = SmallFish.bodyWaveDelay(index, phase);
      }
      el.append(part);
    }
  }

  static schoolEscape(fish, width, now, minY, maxY) {
    if (fish.spacingSuspended) return null;
    const group = fish.group;
    if (group.size < 2) return null;
    if (group.threatTime !== now || group.threatDepth !== fish.depth) {
      group.threatDepth = fish.depth;
      group.threatTime = now;
      group.threat = null;
      let closest = FishTraits.smallFish.largeFishClearance;
      for (const member of group) {
        if (member.depth !== fish.depth) continue;
        for (const large of FishWorld.near(member.x, member.y, closest, fish.depth)) {
          if (!large.traits.tags.includes('large-fish') || large.target?.members?.has(member)) continue;
          const dx = wrappedDelta(member.x - large.x, width);
          const dy = member.y - large.y;
          const distance = Math.hypot(dx, dy);
          if (distance >= closest || distance >= FishTraits.smallFishDistanceFrom(large)) continue;
          closest = distance;
          group.threat = { large, dx, dy, member };
        }
      }
    }
    if (!group.threat) return null;
    const { large, member } = group.threat;
    let { dx, dy } = group.threat;
    // A fish already on the opposite side should never flee through the shark.
    const localX = wrappedDelta(fish.x - large.x, width), localY = fish.y - large.y;
    if (localX * dx + localY * dy < 0 && Math.hypot(localX, localY) < FishTraits.smallFishDistanceFrom(large)) {
      dx = localX;
      dy = localY;
    }
    if ((dy < 0 && fish.y <= minY + 1) || (dy > 0 && fish.y >= maxY - 1)) dy = 0;
    const length = Math.hypot(dx, dy);
    return length ? [dx / length, dy / length] : [member.facing || Math.sign(member.seenVX) || 1, 0];
  }

  static separation(fish, width) {
    if (fish.spacingSuspended) return { x: 0, y: 0, pressure: 0 };
    let x = 0, y = 0, pressure = 0, peerHeading, peerPressure = 0;
    for (const other of FishWorld.near(fish.x, fish.y, FishTraits.smallFish.largeFishClearance, fish.depth)) {
      if (other.traits.tags.includes('medium-fish')) continue;
      if (other.constructor === fish.constructor && fish.constructor.usesSeparationGrid) continue;
      if (other.depth !== fish.depth || other === fish) continue;
      const dx = wrappedDelta(fish.x - other.x, width);
      const peerRadius = fish.speciesKey === other.speciesKey && fish.traits.peerClearance;
      const clearance = other.traits.tags.includes('large-fish')
        ? FishTraits.smallFishDistanceFrom(other) : peerRadius || fish.traits.baseClearance;
      if (Math.abs(dx) >= clearance) continue;
      const dy = fish.y - other.y;
      const distance = Math.hypot(dx, dy);
      if (distance >= clearance) continue;
      const strength = 1 - distance / clearance;
      if (peerRadius && strength > peerPressure) {
        peerPressure = strength;
        peerHeading = distance ? Math.atan2(dy, dx) : fish.smallFishId < other.smallFishId ? 0 : Math.PI;
      }
      x += strength * (distance ? dx / distance : Math.sign(fish.smallFishId - other.smallFishId));
      y += distance ? strength * dy / distance : 0;
      pressure = Math.max(pressure, strength);
    }
    return { x, y, pressure, peerHeading };
  }
}
