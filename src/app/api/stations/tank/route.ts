import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

function toDbFuelType(value: any): 'ESSENCE' | 'SUPER' | 'GAZOIL' | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const normalized = String(value).toUpperCase();
  if (normalized === 'GAZOIL') return 'GAZOIL';
  if (normalized === 'SUPER') return 'SUPER';
  if (normalized === 'ESSENCE') return 'ESSENCE';
  return undefined;
}

function basculeGroup(fuelType: 'ESSENCE' | 'SUPER' | 'GAZOIL'): string {
  return fuelType === 'GAZOIL' ? 'GAZOIL' : 'ESSENCE';
}

// PATCH: Met à jour une cuve
export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const { id, code, fuelType, capacity, initialStock, currentStock } = body || {};

    if (!id || typeof id !== 'string') {
      return NextResponse.json({ success: false, message: 'ID de la cuve requis.' }, { status: 400 });
    }

    const data: any = {};
    if (typeof code === 'string' && code.trim()) data.code = code.trim();

    const dbFuel = toDbFuelType(fuelType);
    if (dbFuel) {
      data.fuelType = dbFuel;
      data.basculeGroup = basculeGroup(dbFuel);
    }

    if (capacity !== undefined) {
      const n = Number(capacity);
      if (!Number.isFinite(n) || n <= 0) {
        return NextResponse.json({ success: false, message: 'Capacité invalide.' }, { status: 400 });
      }
      data.capacity = n;
    }

    if (initialStock !== undefined) {
      const n = Number(initialStock);
      if (!Number.isFinite(n) || n < 0) {
        return NextResponse.json({ success: false, message: 'Stock initial invalide.' }, { status: 400 });
      }
      data.initialStock = n;
    }

    if (currentStock !== undefined) {
      const n = Number(currentStock);
      if (!Number.isFinite(n) || n < 0) {
        return NextResponse.json({ success: false, message: 'Stock actuel invalide.' }, { status: 400 });
      }
      data.currentStock = n;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ success: false, message: 'Aucune modification fournie.' }, { status: 400 });
    }

    const tank = await prisma.tank.update({ where: { id }, data });
    return NextResponse.json({ success: true, tank });
  } catch (error: any) {
    console.error('Erreur PATCH /api/stations/tank:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la mise à jour de la cuve', error: error.message },
      { status: 500 }
    );
  }
}
