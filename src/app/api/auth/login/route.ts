import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';

export async function POST(request: Request) {
  try {
    const { username, password } = await request.json();
    const cleanIdentifier = (username || '').trim();
    const cleanPassword = (password || '').trim();

    if (!cleanIdentifier || !cleanPassword) {
      return NextResponse.json({ error: 'Usuário e senha são obrigatórios' }, { status: 400 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    let emailToAuth: string | null = null;
    let profile: { id: string; name: string; role: string; tenant_id: string } | null = null;

    if (cleanIdentifier.includes('@')) {
      emailToAuth = cleanIdentifier.toLowerCase();
    } else {
      const { data: foundProfile } = await supabaseAdmin
        .from('user_profiles')
        .select('id, name, role, tenant_id')
        .ilike('name', cleanIdentifier)
        .limit(1)
        .maybeSingle();

      if (!foundProfile) {
        return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
      }

      profile = foundProfile;
      const { data: authUserData, error: authUserError } = await supabaseAdmin.auth.admin.getUserById(foundProfile.id);
      if (authUserError || !authUserData?.user?.email) {
        return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
      }
      emailToAuth = authUserData.user.email;
    }

    if (!emailToAuth) {
      return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
    }

    const supabaseAuth = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const { data: signInData, error: signInError } = await supabaseAuth.auth.signInWithPassword({
      email: emailToAuth,
      password: cleanPassword
    });

    if (signInError || !signInData?.user) {
      return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
    }

    if (!profile) {
      const { data: foundProfile } = await supabaseAdmin
        .from('user_profiles')
        .select('id, name, role, tenant_id')
        .eq('id', signInData.user.id)
        .limit(1)
        .maybeSingle();

      if (!foundProfile) {
        return NextResponse.json({ error: 'Perfil de usuário não encontrado' }, { status: 403 });
      }
      profile = foundProfile;
    }

    const normalizedRole = profile.role.toUpperCase();

    // Cria os dados da sessão
    const sessionData = JSON.stringify({
      id: profile.id,
      username: profile.name,
      name: profile.name,
      role: normalizedRole
    });

    // Encriptação real deveria ser usada, mas para MVP faremos Base64 básico
    const sessionEncoded = Buffer.from(sessionData).toString('base64');

    const cookieStore = await cookies();
    cookieStore.set('session', sessionEncoded, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7 // 1 semana
    });

    // Dispara a rotina autônoma de sincronização dos últimos 3 dias (Bling) + Reconciliação de Cashback/Conversão em segundo plano
    try {
      const { SyncRecentOrdersUseCase } = require('@/lib/application/use-cases/SyncRecentOrdersUseCase');
      const syncUseCase = new SyncRecentOrdersUseCase(profile.tenant_id || 'd948b6cc-cc2c-4399-8525-02f17f281d38');
      syncUseCase.execute(3).catch((err: any) => console.error('Erro na sincronização em segundo plano no login:', err));
    } catch (e) {
      // Continua sem bloquear o login do usuário
    }

    return NextResponse.json({ success: true, user: { name: profile.name, role: normalizedRole } });
  } catch (error) {
    console.error('ERRO NO LOGIN:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
