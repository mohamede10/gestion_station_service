import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// État applicatif complet (station, cuves, pompes, ventes, dépenses, abonnés, etc.)
// stocké dans Supabase pour que les données saisies en local soient visibles en ligne.
const STATE_KEY = 'etscf_station_manager_v1';

declare global {
  // Cache du contrôle de création de table (une seule vérification par instance serverless).
  var __STATION_STATE_TABLE_READY__: Promise<void> | undefined;
}

async function ensureStateTable(): Promise<void> {
  if (!global.__STATION_STATE_TABLE_READY__) {
    global.__STATION_STATE_TABLE_READY__ = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS public.app_state (
          key text PRIMARY KEY,
          data jsonb NOT NULL,
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `);
    })().catch((error) => {
      global.__STATION_STATE_TABLE_READY__ = undefined;
      throw error;
    });
  }
  return global.__STATION_STATE_TABLE_READY__;
}

export async function GET() {
  try {
    await ensureStateTable();

    const rows = await prisma.$queryRaw<{ data: string; updatedAt: Date }[]>`
      SELECT data::text AS data, updated_at AS "updatedAt"
        FROM public.app_state
       WHERE key = ${STATE_KEY}
    `;

    if (!rows || rows.length === 0) {
      return NextResponse.json({ success: true, exists: false, state: null, updatedAt: null });
    }

    let state: any = null;
    try {
      state = JSON.parse(rows[0].data);
    } catch {
      state = null;
    }

    return NextResponse.json({
      success: true,
      exists: state !== null,
      state,
      updatedAt: rows[0].updatedAt ? new Date(rows[0].updatedAt).toISOString() : null,
    });
  } catch (error: any) {
    console.error('Erreur GET /api/state:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de la récupération de l’état applicatif', error: error.message },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const state = body?.state;

    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      return NextResponse.json(
        { success: false, message: 'État applicatif invalide.' },
        { status: 400 }
      );
    }

    await ensureStateTable();

    const json = JSON.stringify(state);
    const rows = await prisma.$queryRaw<{ updatedAt: Date }[]>`
      INSERT INTO public.app_state (key, data, updated_at)
      VALUES (${STATE_KEY}, ${json}::jsonb, now())
      ON CONFLICT (key)
      DO UPDATE SET data = EXCLUDED.data, updated_at = now()
      RETURNING updated_at AS "updatedAt"
    `;

    return NextResponse.json({
      success: true,
      updatedAt: rows[0]?.updatedAt ? new Date(rows[0].updatedAt).toISOString() : new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('Erreur PUT /api/state:', error);
    return NextResponse.json(
      { success: false, message: 'Erreur lors de l’enregistrement de l’état applicatif', error: error.message },
      { status: 500 }
    );
  }
}
