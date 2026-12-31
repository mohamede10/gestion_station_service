import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { buildManagerEmail } from '@/lib/user-utils';

export const dynamic = 'force-dynamic';

// GET: Récupère toutes les stations avec leurs cuves, pompes et employés
export async function GET() {
  try {
    const stations = await prisma.station.findMany({
      include: {
        tanks: true,
        pumps: true,
        employees: true,
        users: {
          select: {
            id: true,
            username: true,
            fullName: true,
            role: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ success: true, stations });
  } catch (error: any) {
    console.error('Erreur GET /api/stations:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la récupération des stations', error: error.message },
      { status: 500 }
    );
  }
}

// Le front utilise ESSENCE / SUPER / GAZOIL ; la base conserve SUPER pour
// compatibilité historique mais connaît désormais ESSENCE.
type DbFuelType = 'ESSENCE' | 'SUPER' | 'GAZOIL';

function toDbFuelType(value: any, fallback: DbFuelType = 'ESSENCE'): DbFuelType {
  const normalized = String(value || '').toUpperCase();
  if (normalized === 'GAZOIL') return 'GAZOIL';
  if (normalized === 'SUPER') return 'SUPER';
  if (normalized === 'ESSENCE') return 'ESSENCE';
  return fallback;
}

function basculeGroup(fuelType: DbFuelType): string {
  return fuelType === 'GAZOIL' ? 'GAZOIL' : 'ESSENCE';
}

// Génère le prochain code station au format ST-001, ST-002, ST-003, ...
async function generateNextStationCode(): Promise<string> {
  const existing = await prisma.station.findMany({ select: { code: true } });
  let maxNumber = 0;
  for (const station of existing) {
    const match = /^ST-(\d+)$/i.exec((station.code || '').trim());
    if (match) maxNumber = Math.max(maxNumber, Number(match[1]));
  }
  return `ST-${String(maxNumber + 1).padStart(3, '0')}`;
}

// POST: Crée une station complète (avec cuves, pompes, gérant et pompistes)
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { name, city, tanks = [], pumps = [], manager, pompistes = [] } = body;

    if (!name || !city) {
      return NextResponse.json(
        { success: false, message: 'Le nom et la ville sont obligatoires.' },
        { status: 400 }
      );
    }

    const cleanName = name.trim();
    const cleanCity = city.trim();

    // 1. Créer la station avec un code séquentiel généré côté serveur
    let station = null;
    let lastCodeError: any = null;
    for (let attempt = 0; attempt < 5 && !station; attempt++) {
      const code = await generateNextStationCode();
      try {
        station = await prisma.station.create({
          data: { code, name: cleanName, city: cleanCity },
        });
      } catch (err: any) {
        // Collision de code (créations simultanées) : on recalcule et on réessaie
        if (err?.code === 'P2002') {
          lastCodeError = err;
          continue;
        }
        throw err;
      }
    }

    if (!station) {
      return NextResponse.json(
        { success: false, message: 'Impossible de générer un code station unique.', error: lastCodeError?.message },
        { status: 409 }
      );
    }

    // 2. Créer les cuves (première cuve de chaque groupe en service)
    // Numérotation indépendante par carburant : CUVE 01 Essence, CUVE 01 Gazoil...
    const createdTanks: any[] = [];
    const tankCounters: Record<string, number> = { ESSENCE: 0, GAZOIL: 0 };
    for (let i = 0; i < tanks.length; i++) {
      const t = tanks[i];
      const fuelType = toDbFuelType(t.fuelType);
      const group = basculeGroup(fuelType);
      tankCounters[group] = (tankCounters[group] || 0) + 1;
      const fallbackCode = `CUVE ${String(tankCounters[group]).padStart(2, '0')} - ${group}`;
      const tank = await prisma.tank.create({
        data: {
          stationId: station.id,
          code: (t.code && String(t.code).trim()) || fallbackCode,
          fuelType,
          capacity: Number(t.capacity) || 45000,
          initialStock: Number(t.initialStock) || 0,
          currentStock: Number(t.initialStock) || 0,
          valveStatus: createdTanks.some((tk: any) => basculeGroup(tk.fuelType) === group) ? 'CLOSED' : 'OPEN',
          basculeGroup: group,
          suppliesPumpIds: [],
        },
      });
      createdTanks.push(tank);
    }

    // 3. Créer les pompes à deux pistolets (index et prix indépendants)
    const resolveTankId = (
      spec: { tankIndex?: number; tankId?: string; fuelType?: any } | undefined,
      legacy: { tankIndex?: number; tankId?: string; fuelType?: any },
      fallbackFuelType: DbFuelType
    ): string | undefined => {
      if (spec?.tankIndex !== undefined && createdTanks[spec.tankIndex]) {
        return createdTanks[spec.tankIndex].id;
      }
      if (spec?.tankId && createdTanks.some((tk: any) => tk.id === spec.tankId)) {
        return spec.tankId;
      }
      if (legacy.tankIndex !== undefined && createdTanks[legacy.tankIndex]) {
        return createdTanks[legacy.tankIndex].id;
      }
      if (legacy.tankId && createdTanks.some((tk: any) => tk.id === legacy.tankId)) {
        return legacy.tankId;
      }
      const wantedGroup = basculeGroup(toDbFuelType(spec?.fuelType || legacy.fuelType, fallbackFuelType));
      return createdTanks.find((tk: any) => basculeGroup(tk.fuelType) === wantedGroup)?.id
        || createdTanks[0]?.id;
    };

    const createdPumps: any[] = [];
    for (let i = 0; i < pumps.length; i++) {
      const p = pumps[i];
      const legacyFuel = toDbFuelType(p.fuelType, 'ESSENCE');
      const n1Fuel = toDbFuelType(p.pistolet1?.fuelType || p.fuelType, legacyFuel);
      const n1TankId = resolveTankId(p.pistolet1, p, n1Fuel);
      const otherGroup = basculeGroup(n1Fuel) === 'GAZOIL' ? 'ESSENCE' : 'GAZOIL';
      const defaultN2Fuel: DbFuelType = createdTanks.some((tk: any) => basculeGroup(tk.fuelType) === otherGroup)
        ? (otherGroup === 'GAZOIL' ? 'GAZOIL' : 'ESSENCE')
        : n1Fuel;
      const n2Fuel = toDbFuelType(p.pistolet2?.fuelType, defaultN2Fuel);
      const n2TankId = resolveTankId(
        p.pistolet2,
        { tankIndex: undefined, tankId: undefined, fuelType: defaultN2Fuel },
        defaultN2Fuel
      );

      if (n1TankId) {
        const pump = await prisma.pump.create({
          data: {
            stationId: station.id,
            tankId: n1TankId,
            fuelType: n1Fuel,
            name: p.name || `Pompe 0${i + 1}`,
            pistolet1FuelType: n1Fuel,
            pistolet1TankId: n1TankId,
            pistolet1StartIndex: Number(p.pistolet1?.startIndex ?? p.startIndex) || 0,
            pistolet1EndIndex: Number(p.pistolet1?.endIndex ?? p.endIndex) || 0,
            pistolet1ReturnToTank: Number(p.pistolet1?.returnToTank ?? p.returnToTank) || 0,
            pistolet1UnitPrice: Number(p.pistolet1?.unitPrice ?? p.unitPrice) || 12000,
            pistolet2FuelType: n2Fuel,
            pistolet2TankId: n2TankId || null,
            pistolet2StartIndex: Number(p.pistolet2?.startIndex) || 0,
            pistolet2EndIndex: Number(p.pistolet2?.endIndex) || 0,
            pistolet2ReturnToTank: Number(p.pistolet2?.returnToTank) || 0,
            pistolet2UnitPrice: Number(p.pistolet2?.unitPrice ?? p.unitPrice) || 12000,
          },
        });
        createdPumps.push(pump);

        // La cuve sait quelles pommes/pistolets elle alimente.
        for (const tankId of new Set([n1TankId, n2TankId].filter(Boolean) as string[])) {
          const tank = createdTanks.find((tk: any) => tk.id === tankId);
          if (tank && !tank.suppliesPumpIds.includes(pump.id)) {
            tank.suppliesPumpIds.push(pump.id);
          }
        }
      }
    }

    // Persistance des liens cuves ↔ pompes après création des pompes.
    for (const tank of createdTanks) {
      if (tank.suppliesPumpIds.length > 0) {
        await prisma.tank.update({
          where: { id: tank.id },
          data: { suppliesPumpIds: tank.suppliesPumpIds },
        });
      }
    }

    // 4. Créer le compte Gérant si renseigné (email auto-généré si absent)
    if (manager && manager.fullName) {
      const managerUsername = (manager.email || '').trim().toLowerCase() || buildManagerEmail(cleanName);
      const existing = await prisma.user.findUnique({ where: { username: managerUsername } });
      if (!existing) {
        await prisma.user.create({
          data: {
            stationId: station.id,
            username: managerUsername,
            fullName: manager.fullName.trim(),
            passwordHash: manager.password || 'admin',
            role: 'GERANT',
          },
        });
      }
    }

    // 5. Créer les pompistes s'ils sont renseignés
    const createdEmployees: any[] = [];
    for (const emp of pompistes) {
      if (emp.fullName && emp.fullName.trim()) {
        const employee = await prisma.employee.create({
          data: {
            stationId: station.id,
            fullName: emp.fullName.trim(),
            jobTitle: 'Pompiste',
            baseSalary: Number(emp.baseSalary) || 1500000,
            transportAllowance: 150000,
            livingAllowance: 150000,
            housingAllowance: 200000,
            prime: Number(emp.prime) || 0,
            primeLabel: emp.primeLabel || null,
            status: 'ACTIVE',
          },
        });
        createdEmployees.push(employee);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Station "${station.name}" déployée avec succès.`,
      station,
      tanks: createdTanks,
      pumps: createdPumps,
      employees: createdEmployees,
    });
  } catch (error: any) {
    console.error('Erreur POST /api/stations:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la création de la station', error: error.message },
      { status: 500 }
    );
  }
}

// Supprime des stations et leurs dépendances.
// La relation User -> Station n'étant pas en cascade, on supprime d'abord
// les utilisateurs rattachés (sauf le Super Admin) et leurs écritures.
async function purgeStations(stationIds: string[]) {
  if (stationIds.length === 0) return;

  const users = await prisma.user.findMany({
    where: {
      stationId: { in: stationIds },
      role: { not: 'SUPER_ADMIN' },
      username: { not: 'superadmin@etscf.gn' },
    },
    select: { id: true },
  });
  const userIds = users.map((u) => u.id);

  if (userIds.length > 0) {
    await prisma.payment.deleteMany({ where: { recordedById: { in: userIds } } });
    await prisma.expense.deleteMany({ where: { recordedById: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  // Les autres tables liées (cuves, pompes, produits, abonnés, employés...)
  // sont supprimées automatiquement par les contraintes ON DELETE CASCADE.
  await prisma.station.deleteMany({ where: { id: { in: stationIds } } });
}

// PATCH: Met à jour une station (nom, ville, code)
export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const { id, name, city, code } = body || {};
    if (!id) {
      return NextResponse.json({ success: false, message: 'ID de la station requis.' }, { status: 400 });
    }

    const data: any = {};
    if (typeof name === 'string' && name.trim()) data.name = name.trim();
    if (typeof city === 'string' && city.trim()) data.city = city.trim();
    if (typeof code === 'string' && code.trim()) data.code = code.trim();

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ success: false, message: 'Aucune modification fournie.' }, { status: 400 });
    }

    const station = await prisma.station.update({ where: { id }, data });
    return NextResponse.json({ success: true, station });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json({ success: false, message: 'Ce code station existe déjà.' }, { status: 409 });
    }
    console.error('Erreur PATCH /api/stations:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la mise à jour de la station', error: error.message },
      { status: 500 }
    );
  }
}

// DELETE: Supprime une station ou toutes les stations
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const all = searchParams.get('all');

    if (all === 'true') {
      const stations = await prisma.station.findMany({ select: { id: true } });
      await purgeStations(stations.map((s) => s.id));
      return NextResponse.json({ success: true, message: 'Toutes les stations ont été supprimées avec succès.' });
    }

    if (!id) {
      return NextResponse.json({ success: false, message: 'ID de la station requis' }, { status: 400 });
    }

    const station = await prisma.station.findUnique({ where: { id }, select: { id: true } });
    if (!station) {
      return NextResponse.json({ success: false, message: 'Station introuvable.' }, { status: 404 });
    }

    await purgeStations([station.id]);

    return NextResponse.json({ success: true, message: 'Station supprimée avec succès.' });
  } catch (error: any) {
    console.error('Erreur DELETE /api/stations:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la suppression de la station', error: error.message },
      { status: 500 }
    );
  }
}
