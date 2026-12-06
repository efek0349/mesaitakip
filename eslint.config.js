import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig } from 'eslint/config';

export default defineConfig([
  {
    ignores: ['dist', 'android/**', 'ios/**', 'src-tauri/**'],
  },

  // JS kuralları
  js.configs.recommended,

  // Service worker dosyaları (public/sw.js, worker.js): self, fetch, caches, clients vb. globaller
  {
    files: ['worker.js', '**/sw.js'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.serviceworker,
      },
    },
  },

  // TypeScript
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      ecmaVersion: 2023,
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      '@typescript-eslint': tseslint.plugin,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      // TypeScript tür ve DOM global adlarını (örn. NotificationPermission) kendisi çözer;
      // no-undef TS dosyalarında yanlış alarm üretir (typescript-eslint önerisi).
      'no-undef': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'off',

      ...reactHooks.configs.recommended.rules,

      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],

      'react-hooks/exhaustive-deps': 'off',

      // --- XSS savunması: tehlikeli DOM/çalıştırma API'leri yasak ---
      // Kod tabanı şu an bunların hiçbirini kullanmıyor; kurallar ileride yanlışlıkla eklenmesini önler.
      // Kullanıcı verisi (not, ad vb.) yalnızca React'in otomatik kaçışlı JSX metni olarak gösterilmeli.
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'dangerouslySetInnerHTML yasak (XSS). Metni JSX içinde düz metin olarak gösterin.',
        },
        {
          selector: "AssignmentExpression[left.type='MemberExpression'][left.property.name=/^(innerHTML|outerHTML)$/]",
          message: 'innerHTML/outerHTML ataması yasak (XSS). textContent veya JSX kullanın.',
        },
        {
          selector: "CallExpression[callee.type='MemberExpression'][callee.property.name='insertAdjacentHTML']",
          message: 'insertAdjacentHTML yasak (XSS).',
        },
        {
          selector: "CallExpression[callee.type='MemberExpression'][callee.object.name='document'][callee.property.name=/^write(ln)?$/]",
          message: 'document.write yasak (XSS).',
        },
      ],
    },
  },
]);
