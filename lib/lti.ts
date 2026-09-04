import { Provider as lti } from 'ltijs';
import Database from 'ltijs-sequelize';
import { signSession } from './session';
import { fetchUserCourseGroups, courseIdFromToken, courseNameFromToken } from './moodle';
import { ensureUser } from './identity';
import { syncUserGroups } from './access';
import { isAdminSub } from './admin';

export { lti };

/* eslint-disable @typescript-eslint/no-explicit-any */

function parseDbUrl(url: string) {
  // postgresql://user:pass@host:port/db
  const m = url.match(/^\w+:\/\/([^:]+):(.*)@([^:/]+):(\d+)\/(.+)$/);
  if (!m) throw new Error('DATABASE_URL nije u očekivanom formatu');
  const [, user, pass, host, port, database] = m;
  return { user, pass, host, port: Number(port), database };
}

let appPromise: Promise<typeof lti.app> | null = null;

export function getLtiApp() {
  if (appPromise) return appPromise;

  appPromise = (async () => {
    const { user, pass, host, port, database } = parseDbUrl(process.env.DATABASE_URL!);

    // ltijs tabele žive u `public`; schema izolacija nije moguća (vidi CLAUDE.md).
    const db = new Database(database, user, pass, {
      host,
      port,
      dialect: 'postgres',
      logging: false,
      dialectOptions: { ssl: { require: true, rejectUnauthorized: false } },
    });

    lti.setup(
      process.env.LTI_KEY!,
      { plugin: db },
      {
        appRoute: '/api/lti/launch',
        loginRoute: '/api/lti/login',
        keysetRoute: '/api/lti/keys',
        cookies: { secure: true, sameSite: 'None' },
        devMode: false,
        serverless: true,
      },
    );

    /**
     * Launch: identitet -> potpisan session kolačić, članstvo u grupama -> baza.
     *
     * Grupe se upisuju u `anki_user_groups` (a ne u kolačić) pa promena članstva u
     * Moodle-u ima efekta odmah pri sledećem ulasku, bez čekanja isteka kolačića.
     * 303 da posle Moodle POST launch-a browser uradi GET na /study.
     */
    lti.onConnect(async (token: any, _req: unknown, res: any) => {
      const sub: string = String(token.user);
      const name: string | null = token.userInfo?.name ?? token.userInfo?.given_name ?? null;
      const courseId = courseIdFromToken(token);
      const courseName = courseNameFromToken(token);

      try {
        const userId = await ensureUser(sub, name);
        if (courseId) {
          const grupe = await fetchUserCourseGroups(courseId, sub);
          await syncUserGroups(
            userId,
            courseId,
            grupe.map((g) => ({ id: g.id, name: g.name })),
            courseName,
          );
        }
      } catch (e) {
        // Launch ne sme da padne zbog grupa — student i dalje ulazi, samo mu se
        // članstvo nije osvežilo (vidi i dalje ono na čemu ima napredak).
        console.error('[LTI] osvežavanje grupa nije uspelo:', e instanceof Error ? e.message : e);
      }

      const session = signSession({
        sub,
        name,
        courseId: courseId || null,
        isAdmin: isAdminSub(sub),
      });

      res.cookie('anki_session', session, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        // CHIPS: bez ovoga browseri koji gase third-party kolačiće (Safari ITP,
        // Chrome) odbacuju kolačić unutar Moodle iframe-a i student ispada iz sesije.
        partitioned: true,
        path: '/',
        maxAge: 365 * 24 * 60 * 60 * 1000,
      });
      return res.redirect(303, '/study');
    });

    await lti.deploy({ serverless: true });
    return lti.app;
  })();

  return appPromise;
}
