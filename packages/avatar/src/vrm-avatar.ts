import type { VRM } from '@pixiv/three-vrm';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VISEMES } from './lipsync';
import type { AvatarRig, RigFrame } from './rig';

const ARM_REST_RADIANS = 1.2;

export async function loadVrmAvatar(url: string, signal?: AbortSignal): Promise<AvatarRig> {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const response = await fetch(url, signal ? { signal } : {});
  if (!response.ok) throw new Error(`VRM request failed with ${response.status}`);
  const gltf = await loader.parseAsync(await response.arrayBuffer(), '');
  const vrm = gltf.userData.vrm as VRM | undefined;
  if (!vrm) throw new Error('The file is not a VRM model');

  VRMUtils.removeUnnecessaryVertices(vrm.scene);
  VRMUtils.combineSkeletons(vrm.scene);
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((object) => {
    object.frustumCulled = false;
  });

  const humanoid = vrm.humanoid;
  const leftArm = humanoid.getNormalizedBoneNode('leftUpperArm');
  const rightArm = humanoid.getNormalizedBoneNode('rightUpperArm');
  const spine = humanoid.getNormalizedBoneNode('spine');
  const neck = humanoid.getNormalizedBoneNode('neck');
  const headBone = humanoid.getNormalizedBoneNode('head');
  if (leftArm) leftArm.rotation.z = -ARM_REST_RADIANS;
  if (rightArm) rightArm.rotation.z = ARM_REST_RADIANS;

  vrm.update(0);
  const focus = new THREE.Vector3();
  (humanoid.getRawBoneNode('head') ?? vrm.scene).getWorldPosition(focus);

  const lookTarget = new THREE.Object3D();
  vrm.scene.add(lookTarget);
  if (vrm.lookAt) vrm.lookAt.target = lookTarget;

  return {
    kind: 'vrm',
    root: vrm.scene,
    focus,
    update(frame: RigFrame) {
      const { time, mood } = frame;
      if (spine)
        spine.rotation.x = Math.sin(time * 1.7) * 0.015 + (mood === 'listening' ? 0.05 : 0);
      if (neck) neck.rotation.y = Math.sin(time * 0.45) * 0.06 + (mood === 'thinking' ? -0.12 : 0);
      if (headBone) {
        headBone.rotation.z = Math.sin(time * 0.33) * 0.03 + (mood === 'thinking' ? 0.08 : 0);
        headBone.rotation.x = mood === 'listening' ? Math.sin(time * 3) * 0.02 : 0;
      }
      lookTarget.position.set(
        focus.x + frame.gazeX * 0.6,
        focus.y + frame.gazeY * 0.4,
        focus.z + 1.2,
      );

      const expressions = vrm.expressionManager;
      if (expressions) {
        for (const viseme of VISEMES) expressions.setValue(viseme, frame.visemes[viseme]);
        expressions.setValue('blink', frame.blink);
      }
      vrm.update(frame.deltaSeconds);
    },
    dispose() {
      VRMUtils.deepDispose(vrm.scene);
    },
  };
}
