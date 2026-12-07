import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import prettier from 'eslint-config-prettier'

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'node_modules'] },
  {
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/restrict-template-expressions': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // `expect(() => fn()).toThrow()` is the standard Vitest idiom and is
      // not actually confusing — only flag void expressions in genuinely
      // ambiguous positions (ternaries, etc).
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    // `expect(obj.method).toHaveBeenCalled()` extracts an unbound method
    // reference by design — the rule's `this`-loss concern doesn't apply
    // to spy assertions. Standard exception for test files.
    //
    // `renderer.scene.children[0].instance as Points` (and similar) is how
    // @react-three/test-renderer hands back the real Three.js object it
    // created; the instance genuinely was constructed by that class, the
    // test-renderer's typing just can't say so. Added to strictTypeChecked
    // in typescript-eslint 8.74 — still enforced for all non-test code.
    files: ['**/*.test.{ts,tsx}'],
    rules: {
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/no-unsafe-class-instance-assignment': 'off',
    },
  },
  prettier,
)
