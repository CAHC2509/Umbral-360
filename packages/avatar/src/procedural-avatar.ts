import * as THREE from 'three';
import type { AvatarRig, RigFrame } from './rig';
import { disposeObject } from './rig';

export type ProceduralLook = {
  skin: string;
  hair: string;
  hairStyle: 'short' | 'bob' | 'bun' | 'long' | 'curly' | 'buzz';
  outfit: string;
};

const HEAD_RADIUS = 0.12;

function skinMaterial(color: string): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.55,
    sheen: 0.4,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(color).offsetHSL(0, 0, 0.12),
  });
}

function hairMaterial(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.05 });
}

function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: [number, number, number],
  scale: [number, number, number] = [1, 1, 1],
): THREE.Mesh {
  const result = new THREE.Mesh(geometry, material);
  result.position.set(...position);
  result.scale.set(...scale);
  return result;
}

function buildHair(style: ProceduralLook['hairStyle'], material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const cap = (thetaLength: number, radius = HEAD_RADIUS * 1.06): THREE.Mesh => {
    const shape = mesh(
      new THREE.SphereGeometry(radius, 48, 32, 0, Math.PI * 2, 0, thetaLength),
      material,
      [0, 0.012, -0.008],
      [0.96, 1.08, 1.02],
    );
    shape.rotation.x = -0.28;
    return shape;
  };

  switch (style) {
    case 'buzz':
      group.add(cap(Math.PI * 0.48, HEAD_RADIUS * 1.015));
      break;
    case 'short': {
      group.add(cap(Math.PI * 0.5));
      const fringe = mesh(
        new THREE.SphereGeometry(HEAD_RADIUS * 0.55, 32, 16),
        material,
        [0.035, 0.085, 0.07],
        [1.3, 0.45, 0.6],
      );
      fringe.rotation.z = -0.35;
      group.add(fringe);
      break;
    }
    case 'bob': {
      group.add(cap(Math.PI * 0.56));
      const sides = mesh(
        new THREE.CylinderGeometry(
          HEAD_RADIUS * 1.08,
          HEAD_RADIUS * 1.16,
          0.15,
          48,
          1,
          true,
          Math.PI * 0.36,
          Math.PI * 1.28,
        ),
        material,
        [0, -0.015, -0.012],
      );
      group.add(sides);
      break;
    }
    case 'bun':
      group.add(cap(Math.PI * 0.55));
      group.add(mesh(new THREE.SphereGeometry(0.05, 32, 16), material, [0, 0.1, -0.1]));
      break;
    case 'long': {
      group.add(cap(Math.PI * 0.58));
      const back = mesh(
        new THREE.CapsuleGeometry(0.1, 0.16, 8, 24),
        material,
        [0, -0.08, -0.06],
        [1.15, 1, 0.55],
      );
      group.add(back);
      break;
    }
    case 'curly': {
      group.add(cap(Math.PI * 0.52));
      const curl = new THREE.SphereGeometry(0.032, 16, 12);
      for (let index = 0; index < 22; index++) {
        const angle = (index / 22) * Math.PI * 2;
        const ring = index % 2 === 0 ? 0.6 : 0.85;
        group.add(
          mesh(curl, material, [
            Math.cos(angle) * 0.1 * ring,
            0.085 + (index % 3) * 0.012 - ring * 0.02,
            Math.sin(angle) * 0.09 * ring - 0.015,
          ]),
        );
      }
      break;
    }
  }
  return group;
}

export function createProceduralAvatar(look: ProceduralLook): AvatarRig {
  const root = new THREE.Group();
  const skin = skinMaterial(look.skin);
  const hair = hairMaterial(look.hair);
  const outfit = new THREE.MeshStandardMaterial({ color: look.outfit, roughness: 0.75 });
  const collar = new THREE.MeshStandardMaterial({
    color: new THREE.Color(look.outfit).offsetHSL(0, -0.05, 0.18),
    roughness: 0.6,
  });
  const dark = new THREE.MeshStandardMaterial({ color: '#1c1717', roughness: 0.25 });
  const mouthMaterial = new THREE.MeshStandardMaterial({ color: '#4a2226', roughness: 0.6 });
  const highlight = new THREE.MeshBasicMaterial({ color: '#ffffff' });

  const torso = mesh(
    new THREE.CapsuleGeometry(0.17, 0.2, 12, 32),
    outfit,
    [0, -0.39, -0.02],
    [1.55, 1, 0.82],
  );
  root.add(torso);
  root.add(
    mesh(
      new THREE.TorusGeometry(0.06, 0.016, 12, 32),
      collar,
      [0, -0.205, 0],
      [1.1, 1, 0.9],
    ).rotateX(Math.PI / 2),
  );
  root.add(mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.12, 24), skin, [0, -0.15, -0.005]));

  const head = new THREE.Group();
  head.position.set(0, -0.02, 0);
  root.add(head);
  head.add(mesh(new THREE.SphereGeometry(HEAD_RADIUS, 64, 48), skin, [0, 0, 0], [0.9, 1.07, 0.98]));
  head.add(
    mesh(new THREE.SphereGeometry(0.022, 16, 12), skin, [0.106, -0.005, -0.005], [0.6, 1, 0.8]),
  );
  head.add(
    mesh(new THREE.SphereGeometry(0.022, 16, 12), skin, [-0.106, -0.005, -0.005], [0.6, 1, 0.8]),
  );
  head.add(mesh(new THREE.SphereGeometry(0.013, 16, 12), skin, [0, -0.012, 0.115], [0.9, 1, 1]));
  head.add(buildHair(look.hairStyle, hair));

  const eyes: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * 0.04, 0.016, 0.104);
    eye.add(mesh(new THREE.SphereGeometry(0.0145, 24, 16), dark, [0, 0, 0], [1, 1.2, 0.55]));
    eye.add(mesh(new THREE.SphereGeometry(0.0042, 12, 8), highlight, [0.004, 0.006, 0.008]));
    head.add(eye);
    eyes.push(eye);
    const brow = mesh(new THREE.CapsuleGeometry(0.0035, 0.026, 4, 8), hair, [
      side * 0.041,
      0.052,
      0.104,
    ]);
    brow.rotation.z = Math.PI / 2 + side * 0.12;
    head.add(brow);
  }

  const mouth = mesh(
    new THREE.SphereGeometry(0.02, 32, 16),
    mouthMaterial,
    [0, -0.052, 0.104],
    [1.3, 0.2, 0.4],
  );
  head.add(mouth);

  const focus = new THREE.Vector3(0, -0.02, 0);

  return {
    kind: 'procedural',
    root,
    focus,
    update(frame: RigFrame) {
      const { time, visemes, mood } = frame;
      const speakingEnergy = mood === 'speaking' ? 1 : 0;
      torso.scale.y = 1 + Math.sin(time * 1.7) * 0.012;
      head.rotation.y =
        Math.sin(time * 0.45) * 0.07 + frame.gazeX * 0.35 + (mood === 'thinking' ? -0.15 : 0);
      head.rotation.x =
        Math.sin(time * 0.7) * 0.03 -
        frame.gazeY * 0.2 +
        (mood === 'listening' ? 0.06 + Math.sin(time * 3) * 0.02 : 0) +
        (mood === 'thinking' ? -0.12 : 0);
      head.rotation.z =
        Math.sin(time * 0.33) * 0.03 +
        (mood === 'thinking' ? 0.1 : 0) +
        speakingEnergy * Math.sin(time * 2.1) * 0.025;

      const blinkScale = 1 - frame.blink * 0.92;
      for (const eye of eyes) eye.scale.y = blinkScale;

      const width =
        1.3 + 0.55 * visemes.ee + 0.25 * visemes.ih - 0.45 * visemes.ou - 0.3 * visemes.oh;
      const height =
        0.2 +
        1.5 * visemes.aa +
        0.95 * visemes.oh +
        0.75 * visemes.ou +
        0.45 * visemes.ih +
        0.3 * visemes.ee;
      mouth.scale.set(Math.max(0.6, width), Math.min(1.6, height), 0.4 + visemes.ou * 0.3);
    },
    dispose() {
      disposeObject(root);
    },
  };
}
