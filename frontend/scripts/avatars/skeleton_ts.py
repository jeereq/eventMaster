import hashlib,json,os,sys
# Empreinte des modèles et des cartes : l'adresse change avec eux, aucun cache ne mélange deux versions.
d=sys.argv[3]; h=hashlib.sha256()
for n in sorted(os.listdir(d)):
    if n in('avatars.bin','avatars.json') or n.endswith('.webp'): h.update(open(os.path.join(d,n),'rb').read())
k=json.load(open(sys.argv[1]))
f=lambda a:'['+', '.join('['+', '.join(f'{x:g}' for x in v)+']' for v in a)+']'
o='''/**
 * Squelettes des avatars au repos (mètres, sol à y = 0, regard vers +Z).
 * Fichier produit par `scripts/avatars` à partir du corps de base MakeHuman (CC0) : ne pas modifier à la main.
 */
import type { Vec3 } from './avatarMath.ts';

export type AvatarSex = 'female' | 'male';

/** Empreinte des fichiers de `public/avatars`, ajoutée à leur adresse pour qu'aucun cache ne mélange deux versions. */
export const AVATAR_FILES_VERSION = '%s';

export const AVATAR_BONES = %s as const;
export type AvatarBone = (typeof AVATAR_BONES)[number];
export const AVATAR_BONE_PARENTS: readonly number[] = %s;

export interface AvatarSkeleton {
  /** Articulation de chaque os. */
  heads: readonly Vec3[];
  /** Milieu des deux yeux. */
  eyes: Vec3;
}

export const AVATAR_SKELETONS: Record<AvatarSex, AvatarSkeleton> = {
  female: {
    heads: %s,
    eyes: %s,
  },
  male: {
    heads: %s,
    eyes: %s,
  },
};
'''%(h.hexdigest()[:10],'['+', '.join("'%s'"%b for b in k['os'])+']',json.dumps(k['parents']),f(k['F']['tete']),json.dumps([abs(x) if x==0 else x for x in k['F']['yeux']]),f(k['M']['tete']),json.dumps([abs(x) if x==0 else x for x in k['M']['yeux']]))
open(sys.argv[2],'w').write(o)
