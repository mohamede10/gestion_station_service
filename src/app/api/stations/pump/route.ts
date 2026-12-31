import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

type DbFuelType = 'ESSENCE' | 'SUPER' | 'GAZOIL';

function toDbFuelType(value: any): DbFuelType | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const normalized = String(value).toUpperCase();
  if (normalized === 'GAZOIL') return 'GAZOIL';
  if (normalized === 'SUPER') return 'SUPER';
  if (normalized === 'ESSENCE') return 'ESSENCE';
  return undefined;
}

// PATCH: Met à jour une pompe (nom, pistolets et cuves d'alimentation)
// et resynchronise les liens cuves ↔ pompes (suppliesPumpIds).
export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const { id, name, nozzle1, nozzle2 } = body || {};

    if (!id || typeof id !== 'string') {
      return NextResponse.json({ success: false, message: 'ID de la pompe requis.' }, { status: 400 });
    }

    const existing = await prisma.pump.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Pompe introuvable.' }, { status: 404 });
    }

    const stationTanks = await prisma.tank.findMany({
      where: { stationId: existing.stationId },
      select: { id: true, fuelType: true, suppliesPumpIds: true },
    });
    const tankById = new Map(stationTanks.map((t: any) => [t.id, t]));

    const data: any = {};
    if (typeof name === 'string' && name.trim()) data.name = name.trim();

    const targetTankIds: string[] = [];
    let p1TankId: string | undefined = existing.pistolet1TankId || existing.tankId;
    let p2TankId: string | undefined = existing.pistolet2TankId || undefined;

    if (nozzle1?.tankId !== undefined && nozzle1?.tankId !== null) {
      if (!tankById.has(nozzle1.tankId)) {
        return NextResponse.json({ success: false, message: 'Cuve du pistolet 1 introuvable dans cette station.' }, { status: 400 });
      }
      p1TankId = nozzle1.tankId;
      data.pistolet1TankId = p1TankId;
      data.tankId = p1TankId;
    }
    const n1Fuel = toDbFuelType(nozzle1?.fuelType) || (p1TankId ? toDbFuelType(tankById.get(p1TankId)?.fuelType) : undefined);
    if (n1Fuel) {
      data.pistolet1FuelType = n1Fuel;
      data.fuelType = n1Fuel;
    }
    if (nozzle1?.unitPrice !== undefined) {
      const price = Number(nozzle1.unitPrice);
      if (Number.isFinite(price) && price > 0) {
        data.pistolet1UnitPrice = price;
        data.unitPrice = price;
      }
    }

    if (nozzle2?.tankId !== undefined && nozzle2?.tankId !== null) {
      if (!tankById.has(nozzle2.tankId)) {
        return NextResponse.json({ success: false, message: 'Cuve du pistolet 2 introuvable dans cette station.' }, { status: 400 });
      }
      p2TankId = nozzle2.tankId;
      data.pistolet2TankId = p2TankId;
    }
    const n2Fuel = toDbFuelType(nozzle2?.fuelType) || (p2TankId ? toDbFuelType(tankById.get(p2TankId)?.fuelType) : undefined);
    if (n2Fuel) data.pistolet2FuelType = n2Fuel;
    if (nozzle2?.unitPrice !== undefined) {
      const price = Number(nozzle2.unitPrice);
      if (Number.isFinite(price) && price > 0) data.pistolet2UnitPrice = price;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ success: false, message: 'Aucune modification fournie.' }, { status: 400 });
    }

    if (p1TankId) targetTankIds.push(p1TankId);
    if (p2TankId) targetTankIds.push(p2TankId);
    const usedTankIds = new Set(targetTankIds);

    const updated = await prisma.pump.update({ where: { id }, data });

    // Synchronise les cuves desservies par cette pompe.
    for (const tank of stationTanks) {
      const shouldServe = usedTankIds.has(tank.id);
      const has = Array.isArray(tank.suppliesPumpIds) && tank.suppliesPumpIds.includes(id);
      if (shouldServe && !has) {
        await prisma.tank.update({
          where: { id: tank.id },
          data: { suppliesPumpIds: [...(tank.suppliesPumpIds || []), id] },
        });
      } else if (!shouldServe && has) {
        await prisma.tank.update({
          where: { id: tank.id },
          data: { suppliesPumpIds: (tank.suppliesPumpIds || []).filter((pid: string) => pid !== id) },
        });
      }
    }

    return NextResponse.json({ success: true, pump: updated });
  } catch (error: any) {
    console.error('Erreur PATCH /api/stations/pump:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la mise à jour de la pompe', error: error.message },
      { status: 500 }
    );
  }
}
