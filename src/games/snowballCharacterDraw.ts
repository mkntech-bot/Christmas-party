import type { SnowballCharacterDef } from '../../shared/snowballCharacters.ts';

export interface ActiveCharVisualFlags {
  shieldActive?: boolean;
  frozen?: boolean;
  cursed?: boolean;
  slowed?: boolean;
  blazing?: boolean;
  wingsActive?: boolean;
  healing?: boolean;
  dashing?: boolean;
  isClone?: boolean;
}

export function drawHeroCharacter(
  ctx: CanvasRenderingContext2D,
  hero: SnowballCharacterDef,
  aimAngle: number,
  animTime: number,
  isMoving: boolean,
  ammo: number,
  flags: ActiveCharVisualFlags = {}
) {
  const v = hero.visual;
  const facingLeft = Math.cos(aimAngle) < 0;
  const stride = isMoving ? Math.sin(animTime * 15) * 5.5 : 0;

  if (flags.isClone) {
    ctx.globalAlpha = 0.72;
  }

  // Fiery Aura (Chris Force signature or active blazing storm)
  if (v.hasFieryAura || flags.blazing) {
    ctx.save();
    const pulse = 1 + Math.sin(animTime * 10) * 0.1;
    const grad = ctx.createRadialGradient(0, -10, 8, 0, -10, (flags.blazing ? 52 : 34) * pulse);
    grad.addColorStop(0, 'rgba(253, 224, 71, 0.52)');
    grad.addColorStop(0.55, 'rgba(249, 115, 22, 0.35)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -10, (flags.blazing ? 52 : 34) * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Healing Snow sparkle aura
  if (flags.healing) {
    ctx.save();
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(0, -8, 28 + Math.sin(animTime * 8) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Cape behind torso
  if (v.hasCape) {
    const wave = Math.sin(animTime * 8) * (isMoving ? 4 : 1.5);
    ctx.fillStyle = v.secondaryColor;
    ctx.strokeStyle = v.outlineColor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-12, -10);
    ctx.lineTo(-20 + wave, 11);
    ctx.lineTo(0, 7);
    ctx.lineTo(20 + wave, 11);
    ctx.lineTo(12, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Wings (Lia / Girly Bee)
  if (v.hasWings) {
    const flap = Math.sin(animTime * (flags.wingsActive ? 22 : 11)) * 0.25;
    ctx.save();
    if (v.outfitStyle === 'wings') {
      ctx.fillStyle = flags.wingsActive ? '#e0f2fe' : '#bae6fd';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.save();
      ctx.rotate(-0.2 + flap);
      ctx.beginPath();
      ctx.ellipse(-18, -8, 12, 6, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.rotate(0.2 - flap);
      ctx.beginPath();
      ctx.ellipse(18, -8, 12, 6, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(254, 249, 195, 0.9)';
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(-17, -9, 10, 5.5, -0.4 + flap, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(17, -9, 10, 5.5, 0.4 - flap, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Jossy explorer backpack behind torso
  if (v.explorerGear) {
    ctx.fillStyle = v.backpackColor || '#7c4d2b';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-17, -11, 12, 18, 4);
    ctx.fill();
    ctx.stroke();
  }

  // Legs / Boots
  ctx.strokeStyle = v.outlineColor;
  ctx.lineWidth = 2.2;
  if (v.explorerGear) {
    ctx.fillStyle = '#d6b47c';
    ctx.fillRect(-10, 2 + stride * 0.35, 8, 7);
    ctx.fillRect(2, 2 - stride * 0.35, 8, 7);
    ctx.fillStyle = '#5c3317';
    ctx.beginPath();
    ctx.ellipse(-6, 10 + stride * 0.45, 5.8, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(6, 10 - stride * 0.45, 5.8, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = v.secondaryColor;
    ctx.beginPath();
    ctx.ellipse(-7, 10 + stride * 0.4, 5.5, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(7, 10 - stride * 0.4, 5.5, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Torso
  ctx.fillStyle = v.primaryColor;
  ctx.strokeStyle = v.outlineColor;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, -1, 14.5, 12.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Outfit accents
  if (v.outfitStyle === 'bee') {
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(-13, -4, 26, 4);
    ctx.fillRect(-12, 3, 24, 4);
  } else if (v.outfitStyle === 'blazing-hero') {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5, -1);
    ctx.lineTo(0, 6);
    ctx.lineTo(-5, -1);
    ctx.closePath();
    ctx.fill();
  } else if (v.outfitStyle === 'aketi-base') {
    // Cozy white winter puffer jacket trim + sky-blue scarf + crossbody snowflake bag
    ctx.fillStyle = '#6d9cd2';
    ctx.fillRect(-3.5, -10, 7, 20);
    ctx.fillStyle = '#f8fbff';
    ctx.strokeStyle = '#6d9cd2';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-13, -10, 26, 6.5, 3);
    ctx.fill();
    ctx.stroke();
    // Little hanging scarf tail
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(4, -5, 5, 11);
    // Sky-blue satchel bag on side
    ctx.fillStyle = '#7da9d9';
    ctx.strokeStyle = '#334e68';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-17, -1, 8, 9, 2.5);
    ctx.fill();
    ctx.stroke();
  } else if (v.explorerGear) {
    // Khaki shorts belt & gold buckle
    ctx.fillStyle = '#d6b47c';
    ctx.fillRect(-12, 1, 24, 6);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(-3.5, 1, 7, 6);
    // Compass on left hip
    ctx.fillStyle = '#eab308';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(-10, 5, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Rolled treasure map tucked at right side
    ctx.save();
    ctx.translate(15, 2);
    ctx.rotate(-0.35);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-6, -2.5, 12, 5);
    ctx.strokeRect(-6, -2.5, 12, 5);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-1, -2.5, 2, 5);
    ctx.restore();
    // Magnifying glass held front-left
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(-19, 6);
    ctx.stroke();
    ctx.fillStyle = 'rgba(186,230,253,0.75)';
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(-13, -3, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Braided hair behind Jossy's head with gold beads
  if (v.explorerGear) {
    ctx.strokeStyle = '#1f1612';
    ctx.lineWidth = 4.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14, -15);
    ctx.quadraticCurveTo(-18, -6, -15, 2);
    ctx.moveTo(14, -15);
    ctx.quadraticCurveTo(18, -6, 15, 2);
    ctx.stroke();
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(-16, -5, 2.2, 0, Math.PI * 2);
    ctx.arc(16, -5, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Long silver-blue side braid & hair back for Aketi
  if (v.outfitStyle === 'aketi-base') {
    ctx.fillStyle = '#dbeafe';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, -14, 18, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#cfe4fb';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(13, -15);
    ctx.quadraticCurveTo(18, -6, 15, 3);
    ctx.stroke();
  }

  // Head
  ctx.fillStyle = v.skinTone;
  ctx.strokeStyle = v.outlineColor;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, -18, 16.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hair cap
  if (!v.explorerGear && !v.hasHorns) {
    ctx.fillStyle = v.hairColor;
    ctx.beginPath();
    ctx.arc(0, -21, 15.5, Math.PI, 0);
    ctx.fill();
  }

  // Hats / Crowns / Horns
  if (v.explorerGear) {
    // Explorer wide-brim hat + gold band
    ctx.fillStyle = '#6b4226';
    ctx.strokeStyle = '#3b200d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -29, 21, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7c4d2b';
    ctx.beginPath();
    ctx.arc(0, -30, 12, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#eab308';
    ctx.fillRect(-11.5, -32.5, 23, 3.2);
  } else if (v.hatColor) {
    ctx.fillStyle = v.hatColor;
    ctx.strokeStyle = v.outlineColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -24, 15.5, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = v.outfitStyle === 'aketi-base' ? '#93c5fd' : v.secondaryColor;
    ctx.beginPath();
    ctx.roundRect(-16, -28, 32, 6, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = v.outfitStyle === 'aketi-base' ? '#f8fbff' : v.accentColor;
    ctx.beginPath();
    ctx.arc(0, -40, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Snowflake emblem pin on Aketi's beanie
    if (v.outfitStyle === 'aketi-base') {
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(-11, -25, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (v.hasCrown) {
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-11, -30);
    ctx.lineTo(-9, -41);
    ctx.lineTo(-3, -34);
    ctx.lineTo(0, -43);
    ctx.lineTo(3, -34);
    ctx.lineTo(9, -41);
    ctx.lineTo(11, -30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (v.hasHorns) {
    ctx.fillStyle = '#991b1b';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-10, -28);
    ctx.quadraticCurveTo(-20, -42, -16, -48);
    ctx.quadraticCurveTo(-7, -40, -5, -31);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(10, -28);
    ctx.quadraticCurveTo(20, -42, 16, -48);
    ctx.quadraticCurveTo(7, -40, 5, -31);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Eyes
  const ex = facingLeft ? -3.5 : 3.5;
  if (v.hasHorns) {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.ellipse(ex - 5, -17, 3, 2.2, 0, 0, Math.PI * 2);
    ctx.ellipse(ex + 5, -17, 3, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(ex - 5, -17, 1.2, 0, Math.PI * 2);
    ctx.arc(ex + 5, -17, 1.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#182436';
    ctx.beginPath();
    ctx.arc(ex - 4.8, -17, 2.4, 0, Math.PI * 2);
    ctx.arc(ex + 4.8, -17, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 5.6, -18, 0.9, 0, Math.PI * 2);
    ctx.arc(ex + 4.0, -18, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Held snowball
  if (ammo > 0) {
    const hx = Math.cos(aimAngle) * 19;
    const hy = Math.sin(aimAngle) * 12 - 2;
    ctx.fillStyle = v.hasFieryAura ? '#fde047' : '#ffffff';
    ctx.strokeStyle = v.hasFieryAura ? '#ea580c' : '#2a5585';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx, hy, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Protective Shield Dome overlay
  if (flags.shieldActive) {
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -12, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Frozen ice cube encasement (Aketi Frost Freeze!)
  if (flags.frozen) {
    ctx.save();
    ctx.fillStyle = 'rgba(125, 211, 252, 0.56)';
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.roundRect(-22, -40, 44, 54, 7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Devil's Curse mark (Kweku Bonsam!)
  if (flags.cursed) {
    ctx.save();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, -12, 27 + Math.sin(animTime * 10) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.globalAlpha = 1;
}
