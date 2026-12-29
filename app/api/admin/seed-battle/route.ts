import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json({
    success: false,
    error: 'Artificial leaderboard votes have been retired. Only actual audience votes should affect the standings.',
  }, { status: 410 });
}
