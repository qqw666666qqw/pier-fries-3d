import * as THREE from 'three';
import { getPainterlyGradientMap } from './painterly.js';

function createMcDonaldsCartonTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0.0, '#bf1612');
  grad.addColorStop(0.18, '#df221a');
  grad.addColorStop(0.5, '#ee291f');
  grad.addColorStop(0.82, '#da1e17');
  grad.addColorStop(1.0, '#b41310');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  const drawGoldenM = (cx, cy, scale) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.strokeStyle = '#ffbc0d';
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(-64, 54);
    ctx.bezierCurveTo(-60, -64, -10, -68, 0, 26);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, 26);
    ctx.bezierCurveTo(10, -68, 60, -64, 64, 54);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 240, 175, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-58, 36);
    ctx.bezierCurveTo(-54, -56, -13, -58, -3, 14);
    ctx.stroke();
    ctx.restore();
  };

  // Position the iconic Golden Arches high & clear above the gripping fingers!
  drawGoldenM(256, 226, 0.78);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createRedBlueStripedSleeveTexture(isCuff = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // Vivid vibrant red & fresh light sky-blue horizontal coastal knit stripes!
  const stripeH = isCuff ? 32 : 42;
  for (let y = 0; y < 256; y += stripeH) {
    const idx = Math.floor(y / stripeH);
    const isRed = idx % 2 === 0;
    ctx.fillStyle = isRed ? '#ef2b2d' : '#7fd3ff';
    ctx.fillRect(0, y, 512, stripeH);

    // Crisp bright thin accent seam between stripes for clean coastal knit feel
    ctx.fillStyle = isRed ? '#ff595e' : '#aee6ff';
    ctx.fillRect(0, y, 512, 3);
  }

  // Soft subtle knit rib texture
  for (let x = 0; x < 512; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, 0, 3, 256);
  }

  // Extra fine cuff edge hem
  if (isCuff) {
    ctx.fillStyle = '#e52225';
    ctx.fillRect(0, 0, 512, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 16, 512, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createFryTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#ffe375');
  grad.addColorStop(0.2, '#ffd04d');
  grad.addColorStop(0.82, '#f2b82c');
  grad.addColorStop(1.0, '#d9981e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = Math.random() > 0.25 ? 'rgba(180, 112, 18, 0.18)' : 'rgba(255, 252, 240, 0.45)';
    ctx.fillRect(Math.random() * 128, Math.random() * 256, 2 + Math.random() * 3, 2 + Math.random() * 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class HandFriesRig {
  constructor(camera, scene) {
    this.camera = camera;
    this.scene = scene;
    this.maxFries = 16;
    this.friesRemaining = this.maxFries;
    this.extended = true;
    this.mode = 'box';

    this.extendProgress = 0.0;
    this.recoil = 0;
    this.recoilVel = 0;
    this.singleFryCooldown = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.selfEatTimer = 0;
    this.selfEatDuration = 0.72;

    this.root = new THREE.Group();
    this.camera.add(this.root);

    this.armPivot = new THREE.Group();
    this.root.add(this.armPivot);

    this.fryTexture = createFryTexture();
    const gradMap = getPainterlyGradientMap();
    this.fryMat = new THREE.MeshToonMaterial({
      map: this.fryTexture,
      gradientMap: gradMap,
    });

    this._buildArmAndHand();
    this._buildFriesCarton();
    this._buildSingleFry();
    this._buildSelfEatCrumbs();
  }

  _buildArmAndHand() {
    const gradMap = getPainterlyGradientMap();
    const sleeveTex = createRedBlueStripedSleeveTexture(false);
    const sleeveMat = new THREE.MeshToonMaterial({
      map: sleeveTex,
      gradientMap: gradMap,
    });

    const cuffTex = createRedBlueStripedSleeveTexture(true);
    const cuffMat = new THREE.MeshToonMaterial({
      map: cuffTex,
      gradientMap: gradMap,
    });

    const skinMat = new THREE.MeshToonMaterial({
      color: 0xefc2a6,
      gradientMap: gradMap,
    });

    this.armGroup = new THREE.Group();
    this.armGroup.position.set(-0.15, -0.17, -0.82);
    this.armGroup.rotation.set(0.05, 0.14, -0.07);
    this.armGroup.scale.setScalar(0.92);
    this.armPivot.add(this.armGroup);

    const sleeveGeo = new THREE.CylinderGeometry(0.068, 0.095, 0.58, 20);
    const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
    sleeve.position.set(-0.15, -0.44, 0.16);
    sleeve.rotation.set(0.45, 0.0, -0.42);
    this.armGroup.add(sleeve);

    const cuffGeo = new THREE.CylinderGeometry(0.056, 0.065, 0.13, 24);
    const cuff = new THREE.Mesh(cuffGeo, cuffMat);
    cuff.position.set(-0.048, -0.20, 0.052);
    cuff.rotation.set(0.32, 0.5, -0.34);
    this.armGroup.add(cuff);

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.048, 0.08, 16), skinMat);
    wrist.position.set(-0.015, -0.125, 0.022);
    wrist.rotation.set(0.2, 0, -0.2);
    this.armGroup.add(wrist);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 16), skinMat);
    palm.scale.set(1.06, 0.9, 0.62);
    palm.position.set(-0.004, -0.058, 0.016);
    this.armGroup.add(palm);

    this.boxFingersGroup = new THREE.Group();
    this.armGroup.add(this.boxFingersGroup);

    const thumbBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.044, 8, 12), skinMat);
    thumbBase.position.set(-0.058, -0.028, 0.033);
    thumbBase.rotation.set(0.18, 0.22, 0.34);
    this.boxFingersGroup.add(thumbBase);

    const thumbTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.032, 8, 12), skinMat);
    thumbTip.position.set(-0.066, 0.008, 0.037);
    thumbTip.rotation.set(0.05, 0.15, -0.14);
    this.boxFingersGroup.add(thumbTip);

    const fingerOffsets = [
      { x: 0.064, y: 0.006, r: 0.0125, len: 0.042, z: 0.025, rz: 0.26 },
      { x: 0.063, y: -0.017, r: 0.013, len: 0.045, z: 0.029, rz: 0.34 },
      { x: 0.059, y: -0.039, r: 0.012, len: 0.041, z: 0.027, rz: 0.42 },
      { x: 0.053, y: -0.058, r: 0.011, len: 0.035, z: 0.023, rz: 0.5 },
    ];
    for (const f of fingerOffsets) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(f.r, f.len, 8, 12), skinMat);
      finger.position.set(f.x, f.y, f.z);
      finger.rotation.set(0.18, -0.32, f.rz);
      this.boxFingersGroup.add(finger);
    }

    this.singleFingersGroup = new THREE.Group();
    this.singleFingersGroup.visible = false;
    this.armGroup.add(this.singleFingersGroup);

    const pinchThumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.056, 8, 12), skinMat);
    pinchThumb.position.set(-0.024, 0.005, 0.026);
    pinchThumb.rotation.set(0.1, 0, -0.35);
    this.singleFingersGroup.add(pinchThumb);

    const pinchIndex = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.066, 8, 12), skinMat);
    pinchIndex.position.set(0.024, 0.015, 0.02);
    pinchIndex.rotation.set(0.08, 0, 0.3);
    this.singleFingersGroup.add(pinchIndex);

    const curledRest = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), skinMat);
    curledRest.scale.set(1.1, 0.85, 0.8);
    curledRest.position.set(0.028, -0.045, 0.015);
    this.singleFingersGroup.add(curledRest);
  }

  _buildFriesCarton() {
    this.cartonGroup = new THREE.Group();
    this.cartonGroup.position.set(0.0, 0.055, 0.0);
    this.armGroup.add(this.cartonGroup);

    const radialSegs = 40;
    const heightSegs = 12;
    const cartonGeo = new THREE.CylinderGeometry(0.086, 0.062, 0.165, radialSegs, heightSegs, true);
    // Rotate geometry by PI on Y so UV u=0.5 (the Golden Arches 'M') faces directly toward +Z (viewer)!
    cartonGeo.rotateY(Math.PI);
    const pos = cartonGeo.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      z *= 0.56;

      const normY = Math.max(0, Math.min(1, (y + 0.0825) / 0.165));
      const angle = Math.atan2(x, z);
      const backFactor = -Math.cos(angle);
      const scoopOffset = backFactor * 0.035 - (1 - Math.abs(backFactor)) * 0.008;
      y += Math.pow(normY, 1.5) * scoopOffset;

      pos.setXYZ(i, x, y, z);
    }
    cartonGeo.computeVertexNormals();

    const cartonTex = createMcDonaldsCartonTexture();
    const gradMap = getPainterlyGradientMap();
    const outerMat = new THREE.MeshToonMaterial({
      map: cartonTex,
      gradientMap: gradMap,
      side: THREE.FrontSide,
    });
    const innerMat = new THREE.MeshToonMaterial({
      color: 0xe6d9bf,
      gradientMap: gradMap,
      side: THREE.BackSide,
    });

    const outerMesh = new THREE.Mesh(cartonGeo, outerMat);
    const innerMesh = new THREE.Mesh(cartonGeo, innerMat);
    this.cartonGroup.add(outerMesh);
    this.cartonGroup.add(innerMesh);

    const bottomGeo = new THREE.CircleGeometry(0.062, 24);
    bottomGeo.rotateX(Math.PI / 2);
    bottomGeo.scale(1, 1, 0.56);
    const bottomMesh = new THREE.Mesh(bottomGeo, outerMat);
    bottomMesh.position.y = -0.082;
    this.cartonGroup.add(bottomMesh);

    const bedGeo = new THREE.CircleGeometry(0.068, 20);
    bedGeo.rotateX(-Math.PI / 2);
    bedGeo.scale(1, 1, 0.56);
    const bedMesh = new THREE.Mesh(bedGeo, new THREE.MeshStandardMaterial({ color: 0x8f6218, roughness: 0.95 }));
    bedMesh.position.y = 0.025;
    this.cartonGroup.add(bedMesh);

    this.fries = [];
    this.friesContainer = new THREE.Group();
    this.cartonGroup.add(this.friesContainer);

    const fryLayouts = [
      { x: 0.0, z: 0.0, h: 0.132, rx: 0.05, rz: -0.05 },
      { x: -0.024, z: 0.008, h: 0.126, rx: 0.1, rz: 0.16 },
      { x: 0.025, z: 0.006, h: 0.135, rx: 0.06, rz: -0.18 },
      { x: -0.043, z: -0.005, h: 0.118, rx: -0.04, rz: 0.26 },
      { x: 0.044, z: -0.004, h: 0.122, rx: -0.06, rz: -0.25 },
      { x: -0.012, z: -0.015, h: 0.142, rx: -0.12, rz: 0.08 },
      { x: 0.015, z: -0.016, h: 0.138, rx: -0.14, rz: -0.09 },
      { x: -0.035, z: 0.013, h: 0.112, rx: 0.16, rz: 0.2 },
      { x: 0.034, z: 0.013, h: 0.116, rx: 0.14, rz: -0.2 },
      { x: -0.052, z: 0.002, h: 0.106, rx: 0.04, rz: 0.34 },
      { x: 0.053, z: 0.001, h: 0.11, rx: 0.05, rz: -0.32 },
      { x: -0.008, z: 0.017, h: 0.116, rx: 0.2, rz: 0.06 },
      { x: 0.014, z: 0.018, h: 0.12, rx: 0.18, rz: -0.07 },
      { x: -0.027, z: -0.018, h: 0.13, rx: -0.18, rz: 0.18 },
      { x: 0.031, z: -0.018, h: 0.132, rx: -0.16, rz: -0.16 },
      { x: 0.003, z: -0.006, h: 0.125, rx: -0.04, rz: 0.03 },
    ];

    for (let i = 0; i < fryLayouts.length; i++) {
      const cfg = fryLayouts[i];
      const mesh = this._createSingleFryMesh(cfg.h);
      mesh.position.set(cfg.x, 0.018 + cfg.h * 0.44, cfg.z);
      mesh.rotation.set(cfg.rx, (i * 0.7) % Math.PI, cfg.rz);
      this.friesContainer.add(mesh);
      this.fries.push({ mesh, available: true });
    }
  }

  _createSingleFryMesh(length = 0.14) {
    const geo = new THREE.BoxGeometry(0.0135, length, 0.0125, 1, 6, 1);
    const pos = geo.attributes.position;
    const bend = (Math.random() - 0.5) * 0.014;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = y / length + 0.5;
      pos.setX(i, pos.getX(i) + bend * ny * ny);
    }
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, this.fryMat);
  }

  _buildSingleFry() {
    this.singleFryMesh = this._createSingleFryMesh(0.155);
    this.singleFryMesh.position.set(0.002, 0.068, 0.018);
    this.singleFryMesh.rotation.set(0.08, 0.3, -0.08);
    this.singleFryMesh.visible = false;
    this.armGroup.add(this.singleFryMesh);
  }

  setExtended(val) {
    this.extended = Boolean(val);
  }

  setMode(mode) {
    this.mode = mode === 'single' ? 'single' : 'box';
    const isSingle = this.mode === 'single';
    this.cartonGroup.visible = !isSingle;
    this.boxFingersGroup.visible = !isSingle;
    this.singleFingersGroup.visible = isSingle;
    this.singleFryMesh.visible = isSingle && this.friesRemaining > 0 && this.singleFryCooldown <= 0;
  }

  refill() {
    this.friesRemaining = this.maxFries;
    this.singleFryCooldown = 0;
    for (const f of this.fries) {
      f.available = true;
      f.mesh.visible = true;
    }
    if (this.mode === 'single') {
      this.singleFryMesh.visible = true;
    }
    this.recoilVel = 0.32;
  }

  hasAvailableFry() {
    if (!this.extended || this.extendProgress < 0.72) return false;
    if (this.friesRemaining <= 0) return false;
    if (this.mode === 'single' && this.singleFryCooldown > 0) return false;
    return true;
  }

  getTargetFryWorldPos(out = new THREE.Vector3()) {
    if (this.mode === 'single') {
      this.singleFryMesh.updateWorldMatrix(true, false);
      out.set(0, 0.055, 0).applyMatrix4(this.singleFryMesh.matrixWorld);
      return out;
    }
    const avail = this.fries.find((f) => f.available);
    if (avail) {
      avail.mesh.updateWorldMatrix(true, false);
      out.set(0, 0.05, 0).applyMatrix4(avail.mesh.matrixWorld);
      return out;
    }
    this.cartonGroup.updateWorldMatrix(true, false);
    out.set(0, 0.11, 0).applyMatrix4(this.cartonGroup.matrixWorld);
    return out;
  }

  getPerchRimWorldPos(out = new THREE.Vector3()) {
    if (this.mode === 'single') {
      this.armGroup.updateWorldMatrix(true, false);
      out.set(0.055, 0.04, 0.01).applyMatrix4(this.armGroup.matrixWorld);
      return out;
    }
    this.cartonGroup.updateWorldMatrix(true, false);
    out.set(0.068, 0.095, 0.01).applyMatrix4(this.cartonGroup.matrixWorld);
    return out;
  }

  stealOneFry() {
    if (this.friesRemaining <= 0) return null;
    const pos = this.getTargetFryWorldPos(new THREE.Vector3());

    const avail = this.fries.find((f) => f.available);
    if (avail) {
      avail.available = false;
      avail.mesh.visible = false;
    }
    this.friesRemaining = Math.max(0, this.friesRemaining - 1);

    if (this.mode === 'single') {
      this.singleFryMesh.visible = false;
      if (this.friesRemaining > 0) {
        this.singleFryCooldown = 0.9;
      }
    }

    // Gentle, soft tactile bob on the hand (no messy crumbs!)
    this.recoilVel = -0.32;

    return { worldPos: pos, remaining: this.friesRemaining };
  }

  _buildSelfEatCrumbs() {
    // Delicate golden crispy fry crumbs ONLY spawned when the player eats a fry themselves!
    this.crumbs = [];
    const mat = new THREE.MeshStandardMaterial({ color: 0xffd24c, roughness: 0.62 });
    for (let i = 0; i < 32; i++) {
      const s = 0.0042 + Math.random() * 0.0042;
      const geo = new THREE.BoxGeometry(s, s * 0.85, s * 1.15);
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.camera.add(m);
      this.crumbs.push({
        mesh: m,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        life: 0,
      });
    }
  }

  eatOneMyself() {
    if (this.friesRemaining <= 0) return null;
    if (!this.extended) this.extended = true;

    const avail = this.fries.find((f) => f.available);
    if (avail) {
      avail.available = false;
      avail.mesh.visible = false;
    }
    this.friesRemaining = Math.max(0, this.friesRemaining - 1);

    if (this.mode === 'single') {
      this.singleFryMesh.visible = false;
      if (this.friesRemaining > 0) {
        this.singleFryCooldown = 0.75;
      }
    }

    // Trigger first-person bring-to-mouth bite animation + crisp golden crumb burst!
    this.selfEatTimer = this.selfEatDuration;
    this.recoilVel = 0.42;

    for (const c of this.crumbs) {
      c.mesh.visible = true;
      // Spawn near lower-center front of camera (mouth / bite zone!)
      c.mesh.position.set(
        (Math.random() - 0.5) * 0.14,
        -0.06 + (Math.random() - 0.5) * 0.06,
        -0.36 + (Math.random() - 0.5) * 0.08
      );
      c.life = 0.62 + Math.random() * 0.45;
      c.vel.set(
        (Math.random() - 0.5) * 0.52,
        0.18 + Math.random() * 0.34,
        -0.12 - Math.random() * 0.25
      );
      c.rotVel.set(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14
      );
    }

    return { remaining: this.friesRemaining };
  }

  update(dt, elapsed, lookDeltaX = 0, lookDeltaY = 0) {
    const target = this.extended ? 1.0 : 0.0;
    this.extendProgress += (target - this.extendProgress) * Math.min(1, dt * 6.5);

    this.recoil += this.recoilVel * dt;
    const springF = -this.recoil * 58 - this.recoilVel * 9.5;
    this.recoilVel += springF * dt;

    if (this.singleFryCooldown > 0) {
      this.singleFryCooldown -= dt;
      if (this.singleFryCooldown <= 0 && this.mode === 'single' && this.friesRemaining > 0) {
        this.singleFryMesh.visible = true;
        this.recoilVel = 0.25;
      }
    }

    this.swayX += (-lookDeltaX * 0.16 - this.swayX) * Math.min(1, dt * 7);
    this.swayY += (-lookDeltaY * 0.14 - this.swayY) * Math.min(1, dt * 7);

    const p = this.extendProgress;
    const eased = 1 - Math.pow(1 - p, 3);
    const breathY = Math.sin(elapsed * 1.9) * 0.006;
    const breathX = Math.cos(elapsed * 1.3) * 0.004;

    // Smooth bring-toward-mouth self-eating curve
    let eatLift = 0;
    if (this.selfEatTimer > 0) {
      this.selfEatTimer = Math.max(0, this.selfEatTimer - dt);
      const progress = 1 - this.selfEatTimer / this.selfEatDuration;
      eatLift = Math.sin(progress * Math.PI);
    }

    this.armPivot.position.set(
      THREE.MathUtils.lerp(-0.22, 0.0, eased) + breathX + this.swayX + eatLift * 0.09,
      THREE.MathUtils.lerp(-0.56, 0.0, eased) + breathY + this.recoil * 0.12 + this.swayY + eatLift * 0.08,
      THREE.MathUtils.lerp(0.18, 0.0, eased) - this.recoil * 0.06 + eatLift * 0.32
    );
    this.armPivot.rotation.set(
      THREE.MathUtils.lerp(-0.62, 0.0, eased) + this.recoil * 0.35 + eatLift * 0.24,
      this.swayX * 0.45,
      THREE.MathUtils.lerp(0.32, 0.0, eased) + Math.sin(elapsed * 1.2) * 0.015 - eatLift * 0.14
    );

    // Update self-eat golden crispy crumb particles
    for (const c of this.crumbs) {
      if (c.life <= 0) continue;
      c.life -= dt;
      c.vel.y -= 1.45 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.rotVel.x * dt;
      c.mesh.rotation.y += c.rotVel.y * dt;
      c.mesh.rotation.z += c.rotVel.z * dt;
      if (c.life <= 0) c.mesh.visible = false;
    }
  }
}
