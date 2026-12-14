import { AVAILABILITY_URLS, explainAvailabilityError } from '../../schema/availability.js';
import {
  asNodes,
  asText,
  BUSINESS_TYPES,
  BUSINESS_TYPES_TEXT,
  fail,
  isHttpsUrl,
  nodesOfType,
  offersOf,
  pass,
  withJsonLd,
  type JsonNode,
} from '../checks/artifacts.js';
import type { AuditPoint, Check, CheckOutcome } from '../types.js';

const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

const checkBusinessIdentity: Check = (bundle) =>
  withJsonLd(bundle, (nodes) => {
    const business = nodesOfType(nodes, ...BUSINESS_TYPES)[0];
    if (business === undefined) {
      return [fail(`no hay ningún nodo ${BUSINESS_TYPES_TEXT}`)];
    }
    const name = asText(business['name']);
    const hasContact = asText(business['email']) !== undefined || asText(business['telephone']) !== undefined;
    return [
      name === undefined ? fail('el negocio no tiene name') : pass(`name: «${name}»`),
      isHttpsUrl(business['url']) ? pass(`url: ${String(business['url'])}`) : fail('el negocio no tiene url https'),
      hasContact ? pass('tiene datos de contacto') : fail('el negocio no tiene email o telephone'),
    ];
  });

function availabilityOutcome(label: string, value: unknown): CheckOutcome {
  if (typeof value === 'string' && AVAILABILITY_URLS.includes(value)) {
    return pass(`${label}: availability ${value}`);
  }
  if (typeof value === 'string' && AVAILABILITY_URLS.includes(value.replace(/^http:/, 'https:'))) {
    return pass(`${label}: availability ${value} (se acepta http://, pero se recomienda https://)`);
  }
  return fail(`${label}: availability no válida: ${explainAvailabilityError(value)}`);
}

function productOutcomes(product: JsonNode): CheckOutcome[] {
  const label = asText(product['sku']) ?? asText(product['name']) ?? '(producto sin sku)';
  const offers = asNodes(product['offers']);
  if (offers.length === 0) {
    return [fail(`${label}: no tiene ninguna oferta (offers)`)];
  }
  return offers.map((offer) => availabilityOutcome(label, offer['availability']));
}

const checkProductOffers: Check = (bundle) =>
  withJsonLd(bundle, (nodes) => {
    const products = nodesOfType(nodes, 'Product');
    return products.length === 0 ? [fail('no hay ningún nodo Product')] : products.flatMap(productOutcomes);
  });

function textOfPrice(value: unknown): string | undefined {
  return typeof value === 'number' ? String(value) : asText(value);
}

function offerPriceOutcomes(offer: JsonNode): CheckOutcome[] {
  const label = asText(offer['url']) ?? 'oferta';
  const price = textOfPrice(offer['price']);
  const currency = asText(offer['priceCurrency']);
  const vat = asNodes(offer['priceSpecification'])[0]?.['valueAddedTaxIncluded'];
  return [
    price !== undefined && PRICE_PATTERN.test(price)
      ? pass(`${label}: precio ${price}`)
      : fail(`${label}: el precio debe ser un número con 2 decimales como máximo (se lee «${String(offer['price'])}»)`),
    currency !== undefined && CURRENCY_PATTERN.test(currency)
      ? pass(`${label}: moneda ${currency}`)
      : fail(`${label}: la moneda debe ser un código ISO 4217 en mayúsculas (se lee «${String(offer['priceCurrency'])}»)`),
    typeof vat === 'boolean'
      ? pass(`${label}: valueAddedTaxIncluded ${vat}`)
      : fail(`${label}: priceSpecification.valueAddedTaxIncluded debe ser booleano`),
  ];
}

function currenciesOf(offer: JsonNode): string[] {
  const spec = asNodes(offer['priceSpecification'])[0];
  const shipping = asNodes(offer['shippingDetails'])[0];
  const shippingRate = asNodes(shipping?.['shippingRate'])[0];
  return [offer['priceCurrency'], spec?.['priceCurrency'], shippingRate?.['currency']].filter(
    (value): value is string => typeof value === 'string' && CURRENCY_PATTERN.test(value),
  );
}

const checkPriceCurrencyTax: Check = (bundle) =>
  withJsonLd(bundle, (nodes) => {
    const offers = offersOf(nodes);
    if (offers.length === 0) {
      return [fail('no hay ofertas con precio')];
    }
    const currencies = [...new Set(offers.flatMap(currenciesOf))];
    const single =
      currencies.length <= 1
        ? pass(`una sola moneda: ${currencies[0] ?? '(ninguna legible)'}`)
        : fail(`monedas distintas en las ofertas: ${currencies.join(', ')}`);
    return [...offers.flatMap(offerPriceOutcomes), single];
  });

export const businessIdentityPoint: AuditPoint = {
  id: 'business-identity',
  title: 'Datos del negocio',
  severity: 'fail',
  recommendation:
    'Publica en el JSON-LD un nodo OnlineStore, Store u Organization con name, url https y email o telephone.',
  checks: [checkBusinessIdentity],
};

export const productOfferPoint: AuditPoint = {
  id: 'product-offer',
  title: 'Producto y oferta',
  severity: 'fail',
  recommendation:
    'Declara cada Product con su Offer y usa para availability la URL completa de schema.org, p. ej. https://schema.org/InStock.',
  checks: [checkProductOffers],
};

export const priceCurrencyTaxPoint: AuditPoint = {
  id: 'price-currency-tax',
  title: 'Precio, moneda e impuesto',
  severity: 'fail',
  recommendation:
    'Usa precios con 2 decimales como máximo, una única moneda ISO 4217 y valueAddedTaxIncluded booleano en cada oferta.',
  checks: [checkPriceCurrencyTax],
};
