import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AccountDrawerView, AccountMenuView, accesoAdmin, muestraPanel } from '@core/navigation/AccountMenuView';
import { isAccountStatus, type AccountStatus } from '@core/navigation/useCuenta';
import { sstAccountMenu } from '@modules/sst/data/navigation.data';

/**
 * Acceso al panel del header y del menú del celular: en un mismo lugar, "Panel SST" (→ /admin) solo con la sesión
 * de admin que confirma el backend (`/api/sst/cuenta`) e "Ingreso administrador" (→ /admin/ingresar) en cualquier
 * otro caso. Nunca los dos. La protección real es el 403 de la API (backend/test/accesoAdmin.test.ts).
 */

const config = sstAccountMenu;
const SIN_SESION: AccountStatus = { trabajador: null, admin: null };
const TRABAJADOR: AccountStatus = { trabajador: { nombre: 'Andrés' }, admin: null };
const ADMIN: AccountStatus = { trabajador: null, admin: { nombre: 'Carolina' } };
const AMBOS: AccountStatus = { trabajador: { nombre: 'Andrés' }, admin: { nombre: 'Carolina' } };

const header = (status: AccountStatus | null) =>
  renderToStaticMarkup(createElement(AccountMenuView, { status, config, leaving: false, onLogout: () => undefined }));
const drawer = (status: AccountStatus | null) => renderToStaticMarkup(createElement(AccountDrawerView, { status, config }));
const contar = (html: string, texto: string) => html.split(texto).length - 1;

/** El header y el menú del celular muestran el ingreso (y no el panel). */
function esperaIngreso(html: string) {
  expect(html).toContain(`href="${config.adminLoginHref}"`);
  expect(html).toContain(`aria-label="${config.labels.adminLoginAria}"`);
  expect(html).toContain('Ingreso administrador');
  expect(html).toContain('data-account-admin="ingreso"');
  expect(html).not.toContain(`href="${config.adminHref}"`);
  expect(html).not.toContain('Panel SST<');
  expect(html).toMatch(/focus-visible:ring-2/);
}

/** El header y el menú del celular muestran el panel (y no el ingreso). */
function esperaPanel(html: string) {
  expect(html).toContain(`href="${config.adminHref}"`);
  expect(html).toContain(`aria-label="${config.labels.adminAria}"`);
  expect(html).toContain('data-account-admin="panel"');
  expect(html).not.toContain(`href="${config.adminLoginHref}"`);
  expect(html).not.toContain('Ingreso administrador<');
  expect(html).toMatch(/focus-visible:ring-2/);
}

describe('acceso al panel según la sesión', () => {
  it('sin sesión (y mientras carga): "Ingreso administrador" en el header y en el menú del celular', () => {
    for (const status of [null, SIN_SESION]) {
      for (const html of [header(status), drawer(status)]) esperaIngreso(html);
      expect(header(status)).not.toContain('data-account-greeting');
      expect(muestraPanel(status)).toBe(false);
    }
  });

  it('trabajador: su saludo y "Ingreso administrador", nunca "Panel SST"', () => {
    const html = header(TRABAJADOR);
    expect(html).toContain('Hola, Andrés');
    expect(html).toContain('Salir');
    esperaIngreso(html);
    esperaIngreso(drawer(TRABAJADOR));
    expect(muestraPanel(TRABAJADOR)).toBe(false);
  });

  it('admin: "Panel SST" en el mismo lugar, en el header y en el menú del celular', () => {
    esperaPanel(header(ADMIN));
    esperaPanel(drawer(ADMIN));
    expect(muestraPanel(ADMIN)).toBe(true);
    // Con las dos sesiones: saludo del trabajador y el panel (no el ingreso).
    const ambos = header(AMBOS);
    expect(ambos).toContain('Hola, Andrés');
    esperaPanel(ambos);
  });

  it('nunca muestra los dos accesos a la vez', () => {
    for (const status of [null, SIN_SESION, TRABAJADOR, ADMIN, AMBOS]) {
      for (const html of [header(status), drawer(status)]) expect(contar(html, 'data-account-admin=')).toBe(1);
    }
  });

  it('el nombre accesible contiene el texto visible (WCAG 2.5.3)', () => {
    for (const status of [SIN_SESION, ADMIN]) {
      const acceso = accesoAdmin(status, config);
      expect(acceso.aria).toContain(acceso.texto);
    }
  });

  it('valida la forma de /cuenta antes de usarla', () => {
    expect(isAccountStatus(ADMIN)).toBe(true);
    expect(isAccountStatus({ trabajador: { nombre: 1 }, admin: null })).toBe(false);
    expect(isAccountStatus(null)).toBe(false);
  });
});
