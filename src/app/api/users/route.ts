import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const ROLES = ['SUPER_ADMIN', 'GERANT', 'CHEF_PISTE', 'CAISSIER'] as const;
type UserRoleValue = (typeof ROLES)[number];

function isValidRole(value: any): value is UserRoleValue {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

function mapUser(user: any) {
  return {
    id: user.id,
    name: user.fullName,
    email: user.username,
    role: user.role,
    stationId: user.stationId ?? null,
    stationName: user.station?.name || null,
  };
}

async function resolveStationId(stationId: any, role: UserRoleValue): Promise<
  { ok: true; stationId: string | null } | { ok: false; message: string }
> {
  if (role === 'SUPER_ADMIN') {
    return { ok: true, stationId: null };
  }
  if (stationId === null || stationId === undefined || stationId === '') {
    return { ok: true, stationId: null };
  }
  if (typeof stationId !== 'string') {
    return { ok: false, message: 'Station invalide.' };
  }
  const station = await prisma.station.findUnique({ where: { id: stationId }, select: { id: true } });
  if (!station) {
    return { ok: false, message: 'Station introuvable.' };
  }
  return { ok: true, stationId };
}

// GET: Liste des comptes utilisateurs (sans exposer les mots de passe)
export async function GET() {
  try {
    const users = await prisma.user.findMany({
      include: { station: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    });

    return NextResponse.json({
      success: true,
      users: users.map(mapUser),
    });
  } catch (error: any) {
    console.error('Erreur GET /api/users:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la récupération des utilisateurs', error: error.message },
      { status: 500 }
    );
  }
}

// POST: Crée un compte utilisateur (y compris Super Admin)
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { name, email, password, role, stationId } = body || {};

    if (typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ success: false, message: 'Le nom est obligatoire.' }, { status: 400 });
    }
    if (typeof email !== 'string' || !email.trim()) {
      return NextResponse.json({ success: false, message: 'L’email est obligatoire.' }, { status: 400 });
    }
    if (!isValidRole(role)) {
      return NextResponse.json({ success: false, message: 'Rôle invalide.' }, { status: 400 });
    }

    const cleanEmail = email.trim().toLowerCase();
    const duplicate = await prisma.user.findFirst({
      where: { username: { equals: cleanEmail, mode: 'insensitive' } },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { success: false, message: 'Cet email est déjà utilisé par un autre compte.' },
        { status: 409 }
      );
    }

    const stationResult = await resolveStationId(stationId, role);
    if (!stationResult.ok) {
      return NextResponse.json({ success: false, message: stationResult.message }, { status: 400 });
    }

    const created = await prisma.user.create({
      data: {
        fullName: name.trim(),
        username: cleanEmail,
        passwordHash: typeof password === 'string' && password.trim() ? password : 'admin',
        role,
        stationId: stationResult.stationId,
      },
      include: { station: { select: { name: true } } },
    });

    return NextResponse.json({
      success: true,
      message: 'Utilisateur créé avec succès.',
      user: mapUser(created),
    });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json(
        { success: false, message: 'Cet email est déjà utilisé par un autre compte.' },
        { status: 409 }
      );
    }
    console.error('Erreur POST /api/users:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la création de l’utilisateur', error: error.message },
      { status: 500 }
    );
  }
}

// PATCH: Modifier un utilisateur (nom, email, mot de passe, rôle, station)
// Si le compte n'existe pas encore en base (compte local historique), il est créé.
export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const { id, currentEmail, name, email, password, role, stationId } = body || {};

    if ((!id || typeof id !== 'string') && !(typeof currentEmail === 'string' && currentEmail.trim())) {
      return NextResponse.json({ success: false, message: 'ID utilisateur requis.' }, { status: 400 });
    }

    // Recherche par ID, puis par email d'origine (compatibilité avec les identifiants locaux).
    let existing = typeof id === 'string' && id
      ? await prisma.user.findUnique({ where: { id } })
      : null;
    if (!existing && typeof currentEmail === 'string' && currentEmail.trim()) {
      existing = await prisma.user.findFirst({
        where: { username: { equals: currentEmail.trim(), mode: 'insensitive' } },
      });
    }

    if (!existing) {
      // Compte local qui n'avait jamais été synchronisé : on le crée en base.
      const fallbackEmail = String(email || currentEmail || '').trim().toLowerCase();
      if (!fallbackEmail) {
        return NextResponse.json({ success: false, message: 'Email utilisateur requis.' }, { status: 400 });
      }
      if (typeof name !== 'string' || !name.trim()) {
        return NextResponse.json({ success: false, message: 'Le nom est obligatoire.' }, { status: 400 });
      }
      const nextRole: UserRoleValue = role === undefined ? 'GERANT' : (isValidRole(role) ? role : 'GERANT');
      if (role !== undefined && !isValidRole(role)) {
        return NextResponse.json({ success: false, message: 'Rôle invalide.' }, { status: 400 });
      }
      const stationResult = await resolveStationId(stationId, nextRole);
      if (!stationResult.ok) {
        return NextResponse.json({ success: false, message: stationResult.message }, { status: 400 });
      }
      const duplicate = await prisma.user.findFirst({
        where: { username: { equals: fallbackEmail, mode: 'insensitive' } },
        select: { id: true },
      });
      if (duplicate) {
        return NextResponse.json(
          { success: false, message: 'Cet email est déjà utilisé par un autre compte.' },
          { status: 409 }
        );
      }
      const created = await prisma.user.create({
        data: {
          fullName: name.trim(),
          username: fallbackEmail,
          passwordHash: typeof password === 'string' && password.trim() ? password : 'admin',
          role: nextRole,
          stationId: stationResult.stationId,
        },
        include: { station: { select: { name: true } } },
      });
      return NextResponse.json({
        success: true,
        message: 'Utilisateur créé et synchronisé avec succès.',
        user: mapUser(created),
      });
    }

    const data: any = {};

    if (typeof name === 'string' && name.trim()) {
      data.fullName = name.trim();
    }

    if (typeof email === 'string' && email.trim()) {
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail !== existing.username.toLowerCase()) {
        const duplicate = await prisma.user.findFirst({
          where: {
            username: { equals: cleanEmail, mode: 'insensitive' },
            id: { not: existing.id },
          },
          select: { id: true },
        });
        if (duplicate) {
          return NextResponse.json(
            { success: false, message: 'Cet email est déjà utilisé par un autre compte.' },
            { status: 409 }
          );
        }
      }
      data.username = cleanEmail;
    }

    if (typeof password === 'string' && password.trim()) {
      data.passwordHash = password;
    }

    if (role !== undefined) {
      if (!isValidRole(role)) {
        return NextResponse.json({ success: false, message: 'Rôle invalide.' }, { status: 400 });
      }
      data.role = role;
    }

    const effectiveRole: UserRoleValue = data.role || existing.role;

    if (effectiveRole === 'SUPER_ADMIN') {
      data.stationId = null;
    } else if (stationId !== undefined) {
      const stationResult = await resolveStationId(stationId, effectiveRole);
      if (!stationResult.ok) {
        return NextResponse.json({ success: false, message: stationResult.message }, { status: 400 });
      }
      data.stationId = stationResult.stationId;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ success: false, message: 'Aucune modification fournie.' }, { status: 400 });
    }

    const updated = await prisma.user.update({
      where: { id: existing.id },
      data,
      include: { station: { select: { name: true } } },
    });

    return NextResponse.json({
      success: true,
      message: 'Utilisateur mis à jour avec succès.',
      user: mapUser(updated),
    });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json(
        { success: false, message: 'Cet email est déjà utilisé par un autre compte.' },
        { status: 409 }
      );
    }
    console.error('Erreur PATCH /api/users:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la mise à jour de l’utilisateur', error: error.message },
      { status: 500 }
    );
  }
}

// DELETE: Supprime un compte utilisateur (?id=... ou ?email=...)
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const email = searchParams.get('email');

    let existing = id
      ? await prisma.user.findUnique({ where: { id } })
      : null;
    if (!existing && email) {
      existing = await prisma.user.findFirst({
        where: { username: { equals: email.trim(), mode: 'insensitive' } },
      });
    }

    if (!existing) {
      return NextResponse.json({ success: true, message: 'Utilisateur déjà absent.' });
    }

    if (existing.role === 'SUPER_ADMIN' || existing.username.toLowerCase() === 'superadmin@etscf.gn') {
      return NextResponse.json(
        { success: false, message: 'Le compte Super Admin ne peut pas être supprimé.' },
        { status: 400 }
      );
    }

    // Les écritures financières référencent l'utilisateur : on les supprime pour respecter la contrainte FK.
    await prisma.payment.deleteMany({ where: { recordedById: existing.id } });
    await prisma.expense.deleteMany({ where: { recordedById: existing.id } });
    await prisma.user.delete({ where: { id: existing.id } });

    return NextResponse.json({ success: true, message: 'Utilisateur supprimé avec succès.' });
  } catch (error: any) {
    console.error('Erreur DELETE /api/users:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la suppression de l’utilisateur', error: error.message },
      { status: 500 }
    );
  }
}
