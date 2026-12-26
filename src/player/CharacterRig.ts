import * as THREE from 'three';
import type { AssetLoader, CharacterVisualAdapter } from '../core/AssetLoader';
import type { CharacterDefinition, HumanoidBoneName, WeaponStyle } from '../core/Types';
import type { ProceduralTextureSet } from '../shaders/ProceduralTextures';
import {
  attachAnimeOutline,
  createAnimeToonMaterial,
  createStylizedPBRMaterial,
} from '../shaders/ToonMaterials';

/**
 * High-detail stylized anime humanoid rig using smooth LatheGeometry anatomical
 * curves, hybrid cel-shaded face/skin + PBR metallic armor/weapons, anime
 * hair specular highlight ring, and VRM-compatible bone names.
 */
export class ProceduralAnimeRig implements CharacterVisualAdapter {
  public readonly root = new THREE.Group();
  public readonly weaponStyle: WeaponStyle;

  private readonly bones = new Map<HumanoidBoneName, THREE.Object3D>();
  private readonly hairSpringNodes: THREE.Object3D[] = [];
  private readonly skirtFlaps: THREE.Object3D[] = [];
  private readonly capeUpper: THREE.Group;
  private readonly capeLower: THREE.Group;
  private readonly gliderGroup: THREE.Group;
  private readonly gliderLeftWing: THREE.Group;
  private readonly gliderRightWing: THREE.Group;
  private readonly astralHaloRing: THREE.Mesh;

  private readonly primaryWeaponGroup = new THREE.Group();
  private readonly offhandWeaponGroup = new THREE.Group();
  private readonly catalystOrbGroup = new THREE.Group();
  private catalystActive = false;

  private readonly disposables: Array<{ dispose(): void }> = [];

  private capeAngle = 0;
  private capeVel = 0;
  private hairAngle = 0;
  private hairVel = 0;

  constructor(
    def: CharacterDefinition,
    assets: AssetLoader,
    textures: ProceduralTextureSet,
  ) {
    this.root.name = `AnimeRig_${def.id}`;
    this.weaponStyle = def.weaponStyle;

    // Crisp cel-shaded anime skin & hair + Stylized PBR cloth & metallic armor
    const skinMat = createAnimeToonMaterial(assets, {
      color: def.colorSkin,
      gradientSteps: [132, 214, 255],
      rimColor: 0xffe8d6,
      rimStrength: 0.28,
    });
    const primaryMat = createAnimeToonMaterial(assets, {
      color: def.colorPrimary,
      map: textures.fabricAlbedo,
      normalMap: textures.fabricNormal,
      normalScale: 0.75,
      rimColor: def.colorAccent,
      rimStrength: 0.36,
    });
    const secondaryMat = createAnimeToonMaterial(assets, {
      color: def.colorSecondary,
      map: textures.fabricAlbedo,
      normalMap: textures.fabricNormal,
      normalScale: 0.75,
      rimColor: 0xd0e8ff,
      rimStrength: 0.24,
    });
    const metalArmorMat = createStylizedPBRMaterial({
      color: def.colorAccent,
      emissive: def.colorAccent,
      emissiveIntensity: 0.16,
      roughness: 0.24,
      metalness: 0.86,
      envMapIntensity: 1.35,
    });
    const hairMat = createAnimeToonMaterial(assets, {
      color: def.colorHair,
      gradientSteps: [98, 186, 255],
      rimColor: def.colorAccent,
      rimStrength: 0.38,
    });
    const hairGlossMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
    });
    const lashMat = new THREE.MeshBasicMaterial({ color: 0x1e182e });
    const eyeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(def.colorEyes).multiplyScalar(1.35),
    });
    const eyeHighlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf7f8ff });
    const visionMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(def.colorAccent).multiplyScalar(1.5),
    });

    this.disposables.push(
      skinMat,
      primaryMat,
      secondaryMat,
      metalArmorMat,
      hairMat,
      hairGlossMat,
      lashMat,
      eyeMat,
      eyeHighlightMat,
      eyeWhiteMat,
      visionMat,
    );

    const makeMesh = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      outline = true,
      outlineSize = 0.014,
    ): THREE.Mesh => {
      this.disposables.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (outline) {
        attachAnimeOutline(mesh, outlineSize);
      }
      return mesh;
    };

    const makeLathe = (
      pts: Array<[number, number]>,
      segments = 16,
    ): THREE.LatheGeometry =>
      new THREE.LatheGeometry(
        pts.map(([x, y]) => new THREE.Vector2(x, y)),
        segments,
      );

    // --- VRM Humanoid Bone Hierarchy ---
    const hips = new THREE.Group();
    hips.name = 'hips';
    hips.position.set(0, 0.88, 0);
    this.root.add(hips);
    this.bones.set('hips', hips);

    // Smooth Lathe-sculpted flared battle skirt / hip silhouette
    const pelvisGeo = makeLathe(
      [
        [0.215, -0.14],
        [0.185, -0.05],
        [0.145, 0.05],
        [0.135, 0.11],
      ],
      18,
    );
    const pelvisMesh = makeMesh(pelvisGeo, secondaryMat);
    hips.add(pelvisMesh);

    const beltMesh = makeMesh(
      new THREE.CylinderGeometry(0.146, 0.148, 0.052, 16),
      metalArmorMat,
      false,
    );
    beltMesh.position.y = 0.08;
    hips.add(beltMesh);

    const beltBuckle = makeMesh(new THREE.OctahedronGeometry(0.052, 0), visionMat, false);
    beltBuckle.position.set(0, 0.08, 0.15);
    beltBuckle.scale.set(1.1, 0.9, 0.45);
    hips.add(beltBuckle);

    for (const side of [-1, 1]) {
      const flapPivot = new THREE.Group();
      flapPivot.position.set(side * 0.165, 0.04, 0);
      const flap = makeMesh(new THREE.BoxGeometry(0.028, 0.36, 0.22), primaryMat, true, 0.01);
      flap.position.set(side * 0.032, -0.18, -0.02);
      flap.rotation.z = side * 0.18;
      flapPivot.add(flap);
      hips.add(flapPivot);
      this.skirtFlaps.push(flapPivot);
    }

    const visionMesh = makeMesh(new THREE.OctahedronGeometry(0.062, 0), visionMat, true, 0.01);
    visionMesh.position.set(-0.175, 0.075, 0.08);
    hips.add(visionMesh);

    const spine = new THREE.Group();
    spine.name = 'spine';
    spine.position.set(0, 0.1, 0);
    hips.add(spine);
    this.bones.set('spine', spine);

    // Smooth sculpted athletic waist-to-chest profile
    const waistGeo = makeLathe(
      [
        [0.132, 0.0],
        [0.114, 0.09],
        [0.128, 0.2],
      ],
      18,
    );
    const waistMesh = makeMesh(waistGeo, primaryMat);
    spine.add(waistMesh);

    const chest = new THREE.Group();
    chest.name = 'chest';
    chest.position.set(0, 0.19, 0);
    spine.add(chest);
    this.bones.set('chest', chest);

    const torsoGeo = makeLathe(
      [
        [0.124, 0.0],
        [0.158, 0.11],
        [0.168, 0.21],
        [0.128, 0.27],
      ],
      18,
    );
    const torsoMesh = makeMesh(torsoGeo, primaryMat);
    chest.add(torsoMesh);

    const chestPlate = makeMesh(
      new THREE.CylinderGeometry(0.14, 0.11, 0.16, 12),
      metalArmorMat,
      true,
      0.01,
    );
    chestPlate.scale.set(1.1, 1.0, 0.72);
    chestPlate.position.set(0, 0.16, 0.045);
    chest.add(chestPlate);

    const scarfCollar = makeMesh(
      new THREE.TorusGeometry(0.124, 0.036, 10, 18),
      metalArmorMat,
      true,
      0.011,
    );
    scarfCollar.rotation.x = Math.PI / 2;
    scarfCollar.position.y = 0.255;
    chest.add(scarfCollar);

    this.astralHaloRing = makeMesh(
      new THREE.TorusGeometry(0.28, 0.012, 6, 32),
      visionMat,
      false,
    );
    this.astralHaloRing.position.set(0, 0.2, -0.2);
    chest.add(this.astralHaloRing);

    if (def.weaponStyle === 'claymore') {
      for (const side of [-1, 1]) {
        const pauldron = makeMesh(
          new THREE.SphereGeometry(0.105, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
          metalArmorMat,
          true,
          0.012,
        );
        pauldron.position.set(side * 0.22, 0.23, 0);
        pauldron.rotation.z = side * -0.35;
        chest.add(pauldron);
      }
    } else if (def.weaponStyle === 'polearm') {
      for (const side of [-1, 1]) {
        const wingPin = makeMesh(
          new THREE.ConeGeometry(0.05, 0.26, 6),
          metalArmorMat,
          true,
          0.01,
        );
        wingPin.position.set(side * 0.15, 0.25, -0.09);
        wingPin.rotation.z = side * -0.65;
        wingPin.rotation.x = -0.35;
        chest.add(wingPin);
      }
    }

    // Flowing Split Cape / Coat Tails
    this.capeUpper = new THREE.Group();
    this.capeUpper.position.set(0, 0.23, -0.14);
    chest.add(this.capeUpper);

    const capeTopMesh = makeMesh(
      new THREE.BoxGeometry(def.weaponStyle === 'catalyst' ? 0.36 : 0.3, 0.36, 0.032),
      primaryMat,
      true,
      0.011,
    );
    capeTopMesh.position.set(0, -0.18, 0);
    this.capeUpper.add(capeTopMesh);

    this.capeLower = new THREE.Group();
    this.capeLower.position.set(0, -0.35, 0);
    this.capeUpper.add(this.capeLower);

    const capeBottomMesh = makeMesh(
      new THREE.BoxGeometry(def.weaponStyle === 'catalyst' ? 0.44 : 0.36, 0.38, 0.028),
      secondaryMat,
      true,
      0.011,
    );
    capeBottomMesh.position.set(0, -0.19, 0);
    this.capeLower.add(capeBottomMesh);

    // 2-Tier Sculpted Feathered Glider Wings
    this.gliderGroup = new THREE.Group();
    this.gliderGroup.position.set(0, 0.22, -0.17);
    this.gliderGroup.visible = false;
    chest.add(this.gliderGroup);

    const gliderCore = makeMesh(new THREE.OctahedronGeometry(0.105, 0), visionMat, false);
    this.gliderGroup.add(gliderCore);

    const buildWing = (dir: number): THREE.Group => {
      const wingPivot = new THREE.Group();
      wingPivot.position.set(dir * 0.08, 0.03, 0);

      const mainFeather = makeMesh(
        new THREE.BoxGeometry(1.02, 0.032, 0.4),
        metalArmorMat,
        true,
        0.01,
      );
      mainFeather.position.set(dir * 0.5, 0, -0.06);
      mainFeather.rotation.y = dir * -0.18;

      const secondaryFeather = makeMesh(
        new THREE.BoxGeometry(0.76, 0.026, 0.24),
        primaryMat,
        false,
      );
      secondaryFeather.position.set(dir * 0.38, -0.025, -0.24);
      secondaryFeather.rotation.y = dir * -0.34;

      const tipPlume = makeMesh(new THREE.ConeGeometry(0.12, 0.38, 5), visionMat, false);
      tipPlume.rotation.z = dir * -Math.PI * 0.5;
      tipPlume.position.set(dir * 1.05, 0.01, -0.16);

      wingPivot.add(mainFeather, secondaryFeather, tipPlume);
      return wingPivot;
    };

    this.gliderLeftWing = buildWing(-1);
    this.gliderRightWing = buildWing(1);
    this.gliderGroup.add(this.gliderLeftWing, this.gliderRightWing);

    // Neck & Smooth Sculpted Anime Head
    const neck = new THREE.Group();
    neck.name = 'neck';
    neck.position.set(0, 0.26, 0);
    chest.add(neck);
    this.bones.set('neck', neck);

    const neckMesh = makeMesh(
      new THREE.CylinderGeometry(0.046, 0.056, 0.085, 12),
      skinMat,
      false,
    );
    neckMesh.position.y = 0.04;
    neck.add(neckMesh);

    const head = new THREE.Group();
    head.name = 'head';
    head.position.set(0, 0.08, 0);
    neck.add(head);
    this.bones.set('head', head);

    const headMesh = makeMesh(
      new THREE.SphereGeometry(0.155, 22, 18),
      skinMat,
      true,
      0.014,
    );
    headMesh.scale.set(0.94, 1.04, 0.91);
    headMesh.position.y = 0.14;
    head.add(headMesh);

    const chinMesh = makeMesh(new THREE.ConeGeometry(0.092, 0.115, 12), skinMat, false);
    chinMesh.rotation.x = Math.PI;
    chinMesh.position.set(0, 0.05, 0.032);
    head.add(chinMesh);

    // Multi-layered Anime Eyes
    const lashGeo = new THREE.BoxGeometry(0.054, 0.012, 0.024);
    const eyeGeo = new THREE.BoxGeometry(0.046, 0.052, 0.02);
    const pupilGeo = new THREE.BoxGeometry(0.032, 0.038, 0.024);
    const glintGeo = new THREE.BoxGeometry(0.013, 0.013, 0.026);
    this.disposables.push(lashGeo, eyeGeo, pupilGeo, glintGeo);

    for (const side of [-1, 1]) {
      const eyeSocket = new THREE.Group();
      eyeSocket.position.set(side * 0.055, 0.132, 0.128);
      eyeSocket.rotation.y = side * 0.18;

      const lash = new THREE.Mesh(lashGeo, lashMat);
      lash.position.set(0, 0.028, 0.004);
      lash.rotation.z = side * -0.1;

      const sclera = new THREE.Mesh(eyeGeo, eyeWhiteMat);
      const iris = new THREE.Mesh(pupilGeo, eyeMat);
      const glintMain = new THREE.Mesh(glintGeo, eyeHighlightMat);
      glintMain.position.set(0.008, 0.012, 0.003);
      const glintSub = new THREE.Mesh(glintGeo, eyeHighlightMat);
      glintSub.scale.setScalar(0.55);
      glintSub.position.set(-0.007, -0.01, 0.003);

      eyeSocket.add(lash, sclera, iris, glintMain, glintSub);
      head.add(eyeSocket);
    }

    const hairCap = makeMesh(
      new THREE.SphereGeometry(0.168, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.64),
      hairMat,
      true,
      0.014,
    );
    hairCap.position.set(0, 0.155, -0.014);
    hairCap.rotation.x = -0.2;
    head.add(hairCap);

    // Signature anime glossy hair highlight angel-ring
    const hairAngelRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.125, 0.008, 6, 24),
      hairGlossMat,
    );
    hairAngelRing.rotation.x = Math.PI * 0.45;
    hairAngelRing.position.set(0, 0.245, -0.01);
    this.disposables.push(hairAngelRing.geometry);
    head.add(hairAngelRing);

    for (let b = -3; b <= 3; b++) {
      const bang = makeMesh(new THREE.ConeGeometry(0.032, 0.115, 7), hairMat, false);
      bang.position.set(b * 0.025, 0.195, 0.125 - Math.abs(b) * 0.012);
      bang.rotation.x = Math.PI + 0.28;
      bang.rotation.z = b * -0.08;
      head.add(bang);
    }

    for (const side of [-1, 1]) {
      const sideLock = makeMesh(new THREE.ConeGeometry(0.036, 0.23, 8), hairMat, true, 0.01);
      sideLock.position.set(side * 0.138, 0.09, 0.07);
      sideLock.rotation.x = Math.PI - 0.1;
      sideLock.rotation.z = side * 0.12;
      head.add(sideLock);
    }

    if (def.hairStyle === 'ponytail') {
      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, 0.2, -0.15);
      const tailGeo = makeLathe(
        [
          [0.01, -0.44],
          [0.055, -0.28],
          [0.075, -0.12],
          [0.04, 0.0],
        ],
        10,
      );
      const tail = makeMesh(tailGeo, hairMat, true, 0.012);
      tail.rotation.x = -0.22;
      const laurel = makeMesh(new THREE.TorusGeometry(0.095, 0.014, 6, 18), visionMat, false);
      laurel.position.set(0, 0.28, 0.02);
      laurel.rotation.x = Math.PI * 0.4;
      tailPivot.add(tail);
      head.add(tailPivot, laurel);
      this.hairSpringNodes.push(tailPivot);
    } else if (def.hairStyle === 'twintails') {
      for (const side of [-1, 1]) {
        const twinPivot = new THREE.Group();
        twinPivot.position.set(side * 0.155, 0.185, -0.07);
        const twinGeo = makeLathe(
          [
            [0.01, -0.46],
            [0.052, -0.28],
            [0.058, -0.1],
            [0.032, 0.0],
          ],
          10,
        );
        const twin = makeMesh(twinGeo, hairMat, true, 0.012);
        twin.rotation.z = side * 0.18;
        const foxPin = makeMesh(new THREE.ConeGeometry(0.034, 0.09, 4), visionMat, false);
        foxPin.position.set(side * -0.03, 0.07, 0.05);
        twinPivot.add(twin, foxPin);
        head.add(twinPivot);
        this.hairSpringNodes.push(twinPivot);
      }
    } else if (def.hairStyle === 'bob') {
      for (const side of [-1, 1]) {
        const curl = makeMesh(new THREE.CylinderGeometry(0.045, 0.055, 0.22, 10), hairMat, true, 0.012);
        curl.position.set(side * 0.13, 0.09, 0.02);
        head.add(curl);
      }
      const backBob = makeMesh(new THREE.BoxGeometry(0.24, 0.2, 0.1), hairMat, true, 0.012);
      backBob.position.set(0, 0.09, -0.12);
      const crown = makeMesh(new THREE.TorusGeometry(0.092, 0.016, 6, 18), visionMat, false);
      crown.position.set(0, 0.295, 0.04);
      crown.rotation.x = Math.PI * 0.4;
      head.add(backBob, crown);
    } else {
      const backSpike = new THREE.Group();
      backSpike.position.set(0, 0.15, -0.14);
      const mane = makeMesh(new THREE.ConeGeometry(0.115, 0.34, 8), hairMat, true, 0.012);
      mane.position.set(0, -0.09, -0.04);
      mane.rotation.x = -0.5;
      backSpike.add(mane);
      head.add(backSpike);
      this.hairSpringNodes.push(backSpike);
    }

    // --- Smooth Articulated Arms with Flared Cuffs & Gauntlets ---
    const buildArm = (side: -1 | 1, prefix: 'left' | 'right'): void => {
      const upperArm = new THREE.Group();
      upperArm.name = `${prefix}UpperArm`;
      upperArm.position.set(side * 0.2, 0.21, 0);
      chest.add(upperArm);
      this.bones.set(`${prefix}UpperArm`, upperArm);

      const sleeveGeo = makeLathe(
        [
          [0.044, -0.23],
          [0.048, -0.12],
          [0.056, 0.0],
        ],
        12,
      );
      const sleeve = makeMesh(sleeveGeo, primaryMat);
      upperArm.add(sleeve);

      const lowerArm = new THREE.Group();
      lowerArm.name = `${prefix}LowerArm`;
      lowerArm.position.set(0, -0.23, 0);
      upperArm.add(lowerArm);
      this.bones.set(`${prefix}LowerArm`, lowerArm);

      const forearm = makeMesh(new THREE.CylinderGeometry(0.042, 0.036, 0.14, 12), skinMat);
      forearm.position.y = -0.07;
      const gauntlet = makeMesh(new THREE.CylinderGeometry(0.046, 0.04, 0.1, 12), metalArmorMat);
      gauntlet.position.y = -0.165;
      lowerArm.add(forearm, gauntlet);

      const hand = new THREE.Group();
      hand.name = `${prefix}Hand`;
      hand.position.set(0, -0.22, 0);
      lowerArm.add(hand);
      this.bones.set(`${prefix}Hand`, hand);

      const glove = makeMesh(new THREE.SphereGeometry(0.044, 10, 10), secondaryMat, false);
      hand.add(glove);
    };

    buildArm(-1, 'left');
    buildArm(1, 'right');

    // --- Bespoke PBR + Luminous Weapons ---
    this.buildCharacterWeapons(def.weaponStyle, secondaryMat, metalArmorMat, visionMat, makeMesh);

    if (def.weaponStyle === 'catalyst') {
      this.catalystOrbGroup.position.set(0.38, 0.24, 0.18);
      chest.add(this.catalystOrbGroup);
    } else {
      this.bones.get('rightHand')?.add(this.primaryWeaponGroup);
      if (def.weaponStyle === 'dual_katana') {
        this.bones.get('leftHand')?.add(this.offhandWeaponGroup);
      }
    }

    // --- Smooth Tapered Legs with Cuffed Boots & Metallic Knee Guards ---
    const buildLeg = (side: -1 | 1, prefix: 'left' | 'right'): void => {
      const upperLeg = new THREE.Group();
      upperLeg.name = `${prefix}UpperLeg`;
      upperLeg.position.set(side * 0.095, -0.04, 0);
      hips.add(upperLeg);
      this.bones.set(`${prefix}UpperLeg`, upperLeg);

      const thighGeo = makeLathe(
        [
          [0.048, -0.39],
          [0.058, -0.18],
          [0.068, 0.0],
        ],
        14,
      );
      const thigh = makeMesh(thighGeo, secondaryMat);
      upperLeg.add(thigh);

      const lowerLeg = new THREE.Group();
      lowerLeg.name = `${prefix}LowerLeg`;
      lowerLeg.position.set(0, -0.39, 0);
      upperLeg.add(lowerLeg);
      this.bones.set(`${prefix}LowerLeg`, lowerLeg);

      const kneeGuard = makeMesh(new THREE.BoxGeometry(0.075, 0.07, 0.04), metalArmorMat, false);
      kneeGuard.position.set(0, -0.02, 0.045);

      const bootGeo = makeLathe(
        [
          [0.044, -0.39],
          [0.048, -0.19],
          [0.056, 0.0],
        ],
        14,
      );
      const boot = makeMesh(bootGeo, primaryMat);
      lowerLeg.add(kneeGuard, boot);

      const foot = new THREE.Group();
      foot.name = `${prefix}Foot`;
      foot.position.set(0, -0.39, 0);
      lowerLeg.add(foot);
      this.bones.set(`${prefix}Foot`, foot);

      const shoe = makeMesh(new THREE.BoxGeometry(0.09, 0.065, 0.17), secondaryMat);
      shoe.position.set(0, -0.025, 0.038);
      foot.add(shoe);
    };

    buildLeg(-1, 'left');
    buildLeg(1, 'right');
  }

  private buildCharacterWeapons(
    style: WeaponStyle,
    secondaryMat: THREE.Material,
    metalArmorMat: THREE.Material,
    visionMat: THREE.Material,
    makeMesh: (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      outline?: boolean,
      outlineSize?: number,
    ) => THREE.Mesh,
  ): void {
    this.primaryWeaponGroup.position.set(0, -0.02, 0.03);
    this.primaryWeaponGroup.rotation.x = Math.PI * 0.5;

    if (style === 'claymore') {
      const hilt = makeMesh(new THREE.CylinderGeometry(0.028, 0.032, 0.36, 8), secondaryMat, false);
      const guard = makeMesh(new THREE.BoxGeometry(0.36, 0.06, 0.09), metalArmorMat, true, 0.01);
      guard.position.y = 0.17;
      const blade = makeMesh(new THREE.BoxGeometry(0.18, 1.32, 0.034), metalArmorMat, true, 0.012);
      blade.position.y = 0.86;
      const core = makeMesh(new THREE.BoxGeometry(0.07, 1.24, 0.044), visionMat, false);
      core.position.y = 0.86;
      const tip = makeMesh(new THREE.ConeGeometry(0.1, 0.24, 4), metalArmorMat, true, 0.01);
      tip.rotation.y = Math.PI * 0.25;
      tip.position.y = 1.62;
      this.primaryWeaponGroup.add(hilt, guard, blade, core, tip);
    } else if (style === 'catalyst') {
      const orb = makeMesh(new THREE.OctahedronGeometry(0.11, 1), visionMat, false);
      const pageLeft = makeMesh(new THREE.BoxGeometry(0.14, 0.19, 0.018), metalArmorMat, false);
      pageLeft.position.set(-0.07, -0.04, 0);
      pageLeft.rotation.y = 0.45;
      const pageRight = makeMesh(new THREE.BoxGeometry(0.14, 0.19, 0.018), metalArmorMat, false);
      pageRight.position.set(0.07, -0.04, 0);
      pageRight.rotation.y = -0.45;
      const ringA = makeMesh(new THREE.TorusGeometry(0.2, 0.016, 6, 22), metalArmorMat, false);
      const ringB = makeMesh(new THREE.TorusGeometry(0.26, 0.012, 6, 22), visionMat, false);
      ringB.rotation.x = Math.PI * 0.45;
      this.catalystOrbGroup.add(orb, pageLeft, pageRight, ringA, ringB);
    } else if (style === 'dual_katana') {
      const buildKatana = (target: THREE.Group, len: number): void => {
        const hilt = makeMesh(new THREE.CylinderGeometry(0.018, 0.02, 0.22, 8), secondaryMat, false);
        const guard = makeMesh(new THREE.CylinderGeometry(0.058, 0.058, 0.022, 10), metalArmorMat, false);
        guard.position.y = 0.1;
        const blade = makeMesh(new THREE.BoxGeometry(0.045, len, 0.014), metalArmorMat, true, 0.008);
        blade.position.y = 0.1 + len * 0.5;
        const edge = makeMesh(new THREE.BoxGeometry(0.02, len * 0.96, 0.022), visionMat, false);
        edge.position.y = 0.1 + len * 0.5;
        target.add(hilt, guard, blade, edge);
      };
      buildKatana(this.primaryWeaponGroup, 0.88);
      this.offhandWeaponGroup.position.set(0, -0.02, 0.02);
      this.offhandWeaponGroup.rotation.x = -Math.PI * 0.5;
      buildKatana(this.offhandWeaponGroup, 0.66);
    } else {
      const shaft = makeMesh(new THREE.CylinderGeometry(0.024, 0.024, 1.65, 10), secondaryMat, true, 0.008);
      shaft.position.y = 0.35;
      const collar = makeMesh(new THREE.TorusGeometry(0.068, 0.02, 6, 14), metalArmorMat, false);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 1.12;
      const crescent = makeMesh(new THREE.BoxGeometry(0.26, 0.18, 0.024), metalArmorMat, true, 0.008);
      crescent.position.set(0.06, 1.18, 0);
      const spearTip = makeMesh(new THREE.ConeGeometry(0.075, 0.42, 6), visionMat, true, 0.01);
      spearTip.position.y = 1.32;
      this.primaryWeaponGroup.add(shaft, collar, crescent, spearTip);
    }
  }

  getBone(name: HumanoidBoneName): THREE.Object3D | null {
    return this.bones.get(name) ?? null;
  }

  setGliderVisible(visible: boolean, progress: number): void {
    this.gliderGroup.visible = visible;
    if (visible) {
      const s = THREE.MathUtils.clamp(progress, 0.05, 1);
      this.gliderGroup.scale.set(s, s, s);
      const wingSpread = 0.25 - s * 0.22;
      this.gliderLeftWing.rotation.z = -wingSpread;
      this.gliderRightWing.rotation.z = wingSpread;
    }
  }

  setWeaponVisible(visible: boolean): void {
    this.primaryWeaponGroup.visible = visible;
    this.offhandWeaponGroup.visible = visible;
    this.catalystActive = visible;
  }

  updateSecondary(dt: number, elapsed: number, worldVelocity: THREE.Vector3): void {
    const horizSpeed = Math.hypot(worldVelocity.x, worldVelocity.z);
    const fallLift = Math.max(0, -worldVelocity.y * 0.08);
    const targetCape = THREE.MathUtils.clamp(
      0.16 + horizSpeed * 0.085 + fallLift + Math.sin(elapsed * 5.2) * (0.04 + horizSpeed * 0.012),
      0.08,
      1.25,
    );

    const springK = 42;
    const damping = 7.5;
    const capeForce = (targetCape - this.capeAngle) * springK - this.capeVel * damping;
    this.capeVel += capeForce * dt;
    this.capeAngle += this.capeVel * dt;

    this.capeUpper.rotation.x = this.capeAngle;
    this.capeLower.rotation.x = this.capeAngle * 0.45 + Math.sin(elapsed * 6.4) * 0.08;

    const flapFlare = Math.min(0.45, horizSpeed * 0.035);
    this.skirtFlaps.forEach((f, idx) => {
      f.rotation.z = (idx === 0 ? -1 : 1) * (0.08 + flapFlare + Math.sin(elapsed * 5 + idx) * 0.04);
    });

    this.astralHaloRing.rotation.z = elapsed * 0.9;

    const targetHair = THREE.MathUtils.clamp(
      0.12 + horizSpeed * 0.065 + fallLift * 0.9,
      0.05,
      0.95,
    );
    const hairForce = (targetHair - this.hairAngle) * 48 - this.hairVel * 8.2;
    this.hairVel += hairForce * dt;
    this.hairAngle += this.hairVel * dt;

    for (const node of this.hairSpringNodes) {
      node.rotation.x = this.hairAngle + Math.sin(elapsed * 4.7) * 0.05;
    }

    if (this.weaponStyle === 'catalyst') {
      const orbitSpeed = this.catalystActive ? 5.5 : 1.7;
      this.catalystOrbGroup.position.set(
        0.36 + Math.cos(elapsed * orbitSpeed) * 0.08,
        0.24 + Math.sin(elapsed * 3.1) * 0.09,
        0.16 + Math.sin(elapsed * orbitSpeed) * 0.08,
      );
      this.catalystOrbGroup.rotation.y += dt * (this.catalystActive ? 7.0 : 2.2);
      this.catalystOrbGroup.scale.setScalar(this.catalystActive ? 1.38 : 1.0);
    }

    if (this.gliderGroup.visible) {
      const flutter = Math.sin(elapsed * 7.5) * 0.05;
      this.gliderLeftWing.rotation.z = flutter;
      this.gliderRightWing.rotation.z = -flutter;
    }
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
