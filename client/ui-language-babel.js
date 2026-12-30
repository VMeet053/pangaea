// Translate display text at render time, keeping form values and API data unchanged.
export default function uiLanguageBabel({ types: t }) {
  const displayAttributes = new Set(['placeholder', 'title', 'aria-label', 'alt']);
  return {
    visitor: {
      Program: {
        enter(path, state) {
          state.translateIdentifier = path.scope.generateUidIdentifier('translateUi');
          state.languageHookIdentifier = path.scope.generateUidIdentifier('useUiLanguage');
          state.countryIdentifier = path.scope.generateUidIdentifier('translateCountry');
          state.usesCountries = false;
          state.hasTranslatedUi = false;
        },
        exit(path, state) {
          if (!state.hasTranslatedUi) return;
          let usesLanguage = false;
          // Subscribe each page and shared component, including router-cached pages.
          for (const statement of path.get('body')) {
            const declaration = statement.isExportDeclaration() ? statement.get('declaration') : statement;
            const candidates = declaration?.isFunctionDeclaration() ? [declaration] :
              declaration?.isVariableDeclaration() ? declaration.get('declarations').map(item => item.get('init')) : [];
            for (const candidate of candidates) {
              if (!candidate?.node || !(candidate.isFunctionDeclaration() || candidate.isArrowFunctionExpression() || candidate.isFunctionExpression())) continue;
              const name = candidate.node.id?.name || candidate.parentPath.node.id?.name;
              if (!name || !/^[A-Z][A-Za-z0-9]*$/.test(name) || candidate.node.async || candidate.node.generator) continue;
              let hasJsx = false;
              candidate.traverse({
                Function(inner) { inner.skip(); },
                JSXElement(inner) { hasJsx = true; inner.stop(); },
                JSXFragment(inner) { hasJsx = true; inner.stop(); }
              });
              if (!hasJsx) continue;
              if (!t.isBlockStatement(candidate.node.body)) {
                candidate.node.body = t.blockStatement([t.returnStatement(candidate.node.body)]);
              }
              candidate.node.body.body.unshift(t.expressionStatement(t.callExpression(t.cloneNode(state.languageHookIdentifier), [])));
              usesLanguage = true;
            }
          }
          path.unshiftContainer('body', t.importDeclaration(
            [
              t.importSpecifier(state.translateIdentifier, t.identifier('translateUi')),
              ...(usesLanguage ? [t.importSpecifier(state.languageHookIdentifier, t.identifier('useLanguage'))] : []),
              ...(state.usesCountries ? [t.importSpecifier(state.countryIdentifier, t.identifier('translateCountry'))] : [])
            ],
            t.stringLiteral('/src/lib/uiLanguage.js')
          ));
        }
      },
      JSXElement(path) {
        const opening = path.node.openingElement;
        if (!t.isJSXIdentifier(opening.name)) return;
        if (opening.attributes.some(attr => t.isJSXAttribute(attr) && t.isJSXIdentifier(attr.name, { name: 'data-no-translate' }))) {
          path.skip();
          return;
        }
        if (['textarea', 'code', 'pre'].includes(opening.name.name)) {
          path.skip();
          return;
        }
        if (opening.name.name !== 'option' || opening.attributes.some(attr =>
          t.isJSXAttribute(attr) && t.isJSXIdentifier(attr.name, { name: 'value' })
        )) return;
        const children = t.react.buildChildren(path.node);
        if (children.length !== 1 || !(
          t.isStringLiteral(children[0]) || t.isIdentifier(children[0]) || t.isMemberExpression(children[0])
        )) {
          path.skip();
          return;
        }
        // A native option without a value uses its text as the submitted value.
        opening.attributes.push(t.jsxAttribute(t.jsxIdentifier('value'), t.jsxExpressionContainer(t.cloneNode(children[0]))));
      },
      JSXText(path, state) {
        const children = t.react.buildChildren({ type: 'JSXElement', children: [path.node] });
        const value = children.length === 1 && t.isStringLiteral(children[0]) ? children[0].value : '';
        if (!/[A-Za-z]/.test(value)) return;
        state.hasTranslatedUi = true;
        path.replaceWith(t.jsxExpressionContainer(t.callExpression(
          t.cloneNode(state.translateIdentifier), [t.stringLiteral(value), t.booleanLiteral(true)]
        )));
        path.skip();
      },
      CallExpression(path, state) {
        const callee = path.node.callee;
        const isDialog = t.isIdentifier(callee) && ['alert', 'confirm'].includes(callee.name) ||
          t.isMemberExpression(callee) && t.isIdentifier(callee.object, { name: 'window' }) &&
          t.isIdentifier(callee.property) && ['alert', 'confirm'].includes(callee.property.name);
        if (!isDialog || !t.isStringLiteral(path.node.arguments[0])) return;
        state.hasTranslatedUi = true;
        path.node.arguments[0] = t.callExpression(t.cloneNode(state.translateIdentifier), [path.node.arguments[0], t.booleanLiteral(true)]);
      },
      JSXAttribute(path, state) {
        if (!t.isJSXIdentifier(path.node.name) || !displayAttributes.has(path.node.name.name)) return;
        const value = path.node.value;
        const expression = t.isStringLiteral(value) ? value : t.isJSXExpressionContainer(value) ? value.expression : null;
        if (!expression || t.isJSXEmptyExpression(expression)) return;
        state.hasTranslatedUi = true;
        path.node.value = t.jsxExpressionContainer(t.callExpression(
          t.cloneNode(state.translateIdentifier),
          [expression, ...(t.isStringLiteral(expression) ? [t.booleanLiteral(true)] : [])]
        ));
      },
      JSXExpressionContainer: {
        exit(path, state) {
          if (!path.parentPath.isJSXElement() && !path.parentPath.isJSXFragment()) return;
          const expression = path.node.expression;
          if (t.isJSXEmptyExpression(expression) || t.isJSXElement(expression) || t.isJSXFragment(expression)) return;
          if (t.isCallExpression(expression) && t.isIdentifier(expression.callee, { name: state.translateIdentifier.name })) return;
          state.hasTranslatedUi = true;
          const inCountryOption = path.parentPath.isJSXElement() &&
            t.isJSXIdentifier(path.parentPath.node.openingElement.name, { name: 'option' }) &&
            (t.isIdentifier(expression, { name: 'country' }) ||
              (t.isMemberExpression(expression) && t.isIdentifier(expression.object, { name: 'country' }) &&
                t.isIdentifier(expression.property, { name: 'name' })));
          if (inCountryOption) state.usesCountries = true;
          const displayLabel = t.isMemberExpression(expression) && !expression.computed &&
            t.isIdentifier(expression.property) && ['label', 'placeholder', 'subtitle'].includes(expression.property.name);
          const staticLabel = t.isStringLiteral(expression) || displayLabel;
          path.node.expression = t.callExpression(t.cloneNode(inCountryOption ? state.countryIdentifier : state.translateIdentifier),
            [expression, ...(!inCountryOption && staticLabel ? [t.booleanLiteral(true)] : [])]);
        }
      }
    }
  };
}
