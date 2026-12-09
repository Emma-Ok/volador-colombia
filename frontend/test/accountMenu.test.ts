import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AccountDrawerView, AccountMenuView, muestraPanel } from '@core/navigation/AccountMenuView';
import { isAccountStatus, type AccountStatus } from '@core/navigation/useCuenta';
import { sstAccountMenu } from '@modules/sst/data/navigation.data';

/**
 * Botón "Panel SST" del header y del menú del celular: solo se renderiza con la sesión de admin que confirma el
 * backend (`/api/sst/cuenta`); para el trabajador no existe en el HTML. La protección real es el 403 de la API
 * (backend/test/accesoAdmin.test.ts).
 */

const config = sstAccountMenu;
const TRABAJADOR: AccountStatus = { trabajador: { nombre: 'Andrés' }, admin: null };
const ADMIN: AccountStatus = { trabajador: null, admin: { nombre: 'Carolina' } };
const AMBOS: AccountStatus = { trabajador: { nombre: 'Andrés' }, admin: { nombre: 'Carolina' } };

const header = (status: AccountStatus | null) =>
  renderToStaticMarkup(createElement(AccountMenuView, { status, config, leaving: false, onLogout: () => undefined }));
const drawer = (status: AccountStatus | null) => renderToStaticMarkup(createElement(AccountDrawerView, { status, config }));

describe('acceso "Panel SST" según el rol', () => {
  it('el trabajador no recibe el botón (ni en el header ni en el menú del celular)', () => {
    const html = header(TRABAJADOR);
    expect(html).toContain('Hola, Andrés');
    expect(html).not.toContain('data-account-admin');
    expect(html).not.toContain('Panel SST');
    expect(html).not.toContain(`href="${config.adminHref}"`);
    expect(drawer(TRABAJADOR)).toBe('');
    expect(muestraPanel(TRABAJADOR)).toBe(false);
  });

  it('sin sesión o mientras carga no se renderiza nada', () => {
    expect(header(null)).toBe('');
    expect(drawer(null)).toBe('');
    expect(header({ trabajador: null, admin: null })).toBe('');
  });

  it('el admin ve el botón en el header y en el menú del celular, con nombre accesible', () => {
    for (const html of [header(ADMIN), drawer(ADMIN)]) {
      expect(html).toContain(`href="${config.adminHref}"`);
      expect(html).toContain(`aria-label="${config.labels.adminAria}"`);
      expect(html).toContain('Panel SST');
      // Foco visible (anillo del sistema de diseño).
      expect(html).toMatch(/focus-visible:/);
    }
    // El nombre accesible contiene el texto visible (WCAG 2.5.3).
    expect(config.labels.adminAria).toContain(config.labels.admin);
  });

  it('con las dos sesiones muestra el saludo del trabajador y el acceso al panel', () => {
    const html = header(AMBOS);
    expect(html).toContain('Hola, Andrés');
    expect(html).toContain('data-account-admin');
  });

  it('valida la forma de /cuenta antes de usarla', () => {
    expect(isAccountStatus(ADMIN)).toBe(true);
    expect(isAccountStatus({ trabajador: { nombre: 1 }, admin: null })).toBe(false);
    expect(isAccountStatus(null)).toBe(false);
  });
});
