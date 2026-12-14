import type { Definition, Product } from '../schema/definition.js';
import { businessOrigin, formatAmount } from './definition-values.js';
import { jsonForHtml } from './sanitize.js';

const RETURN_WINDOW = 'https://schema.org/MerchantReturnFiniteReturnWindow';
const RETURN_NOT_PERMITTED = 'https://schema.org/MerchantReturnNotPermitted';

function organizationId(definition: Definition): string {
  return `${businessOrigin(definition)}/#organization`;
}

function organizationNode(definition: Definition) {
  const { name, description, url, contact } = definition.business;
  return {
    '@type': 'OnlineStore',
    '@id': organizationId(definition),
    name,
    description,
    url,
    email: contact.email,
  };
}

function returnPolicy(definition: Definition) {
  const { days, url } = definition.policies.return;
  const base = { '@type': 'MerchantReturnPolicy', applicableCountry: definition.tax.jurisdiction };
  return days === 0
    ? { ...base, returnPolicyCategory: RETURN_NOT_PERMITTED, merchantReturnLink: url }
    : { ...base, returnPolicyCategory: RETURN_WINDOW, merchantReturnDays: days, merchantReturnLink: url };
}

function shippingDetails(definition: Definition) {
  const { cost, regions, handling_days: handlingDays } = definition.policies.shipping;
  return {
    '@type': 'OfferShippingDetails',
    shippingRate: {
      '@type': 'MonetaryAmount',
      value: formatAmount(cost.amount),
      currency: cost.currency,
    },
    shippingDestination: regions.map((region) => ({ '@type': 'DefinedRegion', addressCountry: region })),
    deliveryTime: {
      '@type': 'ShippingDeliveryTime',
      handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: handlingDays, unitCode: 'DAY' },
    },
  };
}

function offerNode(definition: Definition, product: Product) {
  const price = formatAmount(product.price.amount);
  return {
    '@type': 'Offer',
    url: product.url,
    price,
    priceCurrency: product.price.currency,
    availability: product.availability,
    priceSpecification: {
      '@type': 'UnitPriceSpecification',
      price,
      priceCurrency: product.price.currency,
      valueAddedTaxIncluded: definition.tax.prices_include_tax,
    },
    seller: { '@id': organizationId(definition) },
    hasMerchantReturnPolicy: returnPolicy(definition),
    shippingDetails: shippingDetails(definition),
  };
}

function productNode(definition: Definition, product: Product) {
  return {
    '@type': 'Product',
    '@id': `${product.url}#product`,
    sku: product.sku,
    name: product.name,
    description: product.description,
    url: product.url,
    offers: offerNode(definition, product),
  };
}

export function buildJsonLd(definition: Definition): string {
  const graph = [
    organizationNode(definition),
    ...definition.products.map((product) => productNode(definition, product)),
  ];
  return `${jsonForHtml({ '@context': 'https://schema.org', '@graph': graph })}\n`;
}
