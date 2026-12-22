// What can be imported: the fields of each kind, the names a client's own file might use for them, and the downloadable templates.
// Field names are the ones dev_import_check understands.
export const KINDS = {
  categories: { label: 'Categories', order: 1, hint: 'Product groups such as Dairy or Drinks.',
    fields: [['name', 'Category name', true, ['category', 'categoryname', 'group']], ['description', 'Description', false, []]],
    example: ['Dairy', 'Milk and cheese'] },
  suppliers: { label: 'Suppliers', order: 2, hint: 'Who the shop buys from. An opening balance is what the shop still owes them.',
    fields: [['name', 'Supplier name', true, ['supplier', 'company', 'vendor']], ['contact_person', 'Contact person', false, ['contact', 'contactname']], ['phone', 'Phone', false, ['mobile', 'tel', 'telephone', 'phonenumber']],
      ['email', 'Email', false, []], ['address', 'Address', false, ['location']], ['tax_pin', 'Tax PIN', false, ['pin', 'krapin', 'taxpin']], ['balance', 'Opening balance', false, ['openingbalance', 'owed', 'amountowed', 'payable']]],
    example: ['Acme Distributors', 'Jane', '0712345678', 'jane@acme.co.ke', 'Industrial Area', 'A001234567B', '0'] },
  products: { label: 'Products', order: 3, hint: 'Name and selling price are needed. Missing categories are created. Stock quantities are not part of this file.',
    fields: [['name', 'Product name', true, ['product', 'item', 'itemname', 'productname']], ['retail_price', 'Selling price', true, ['price', 'sellingprice', 'retailprice', 'sellprice', 'unitprice']],
      ['cost_price', 'Cost price', false, ['cost', 'buyingprice', 'purchaseprice']], ['barcode', 'Barcode', false, ['ean', 'upc', 'barcodes']], ['sku', 'SKU', false, ['itemcode', 'code', 'productcode']],
      ['category', 'Category', false, ['group', 'department']], ['unit', 'Unit', false, ['uom', 'unitofmeasure']], ['supplier', 'Supplier', false, ['vendor']],
      ['tax_rate', 'Tax rate %', false, ['tax', 'vat', 'vatrate']], ['track_inventory', 'Track stock (yes/no)', false, ['trackstock', 'trackinventory']], ['is_active', 'Active (yes/no)', false, ['active']], ['description', 'Description', false, ['notes']]],
    example: ['Milk 500ml', '120', '95', '6161100000011', 'MLK-500', 'Dairy', 'pc', 'Acme Distributors', '16', 'yes', 'yes', ''] },
  customers: { label: 'Customers', order: 4, hint: 'Phone numbers are changed to international form. Opening points and opening debt are set on the customer.',
    fields: [['name', 'Customer name', true, ['customer', 'fullname', 'customername']], ['phone', 'Phone', false, ['mobile', 'tel', 'phonenumber', 'telephone']], ['email', 'Email', false, []],
      ['customer_code', 'Customer code', false, ['code', 'customerno', 'accountno']], ['address', 'Address', false, []], ['city', 'City', false, ['town']],
      ['loyalty_points', 'Opening loyalty points', false, ['points', 'loyaltypoints']], ['outstanding_balance', 'Opening debt', false, ['balance', 'debt', 'owing', 'outstanding', 'openingbalance', 'amountowing']],
      ['credit_limit', 'Credit limit', false, ['limit', 'creditlimit']], ['birthday', 'Birthday (YYYY-MM-DD)', false, ['dob', 'dateofbirth', 'birthdate']], ['note', 'Note', false, ['notes', 'remarks']]],
    example: ['Mary Wanjiku', '0722123456', '', 'C-001', 'Kilimani', 'Nairobi', '0', '0', '0', '', ''] },
};
export const KIND_LIST = Object.entries(KINDS).sort((a, b) => a[1].order - b[1].order);

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// best guess: which column of the client's file holds each field
export function guessMapping(kind, headers) {
  const map = {}, used = new Set();
  const h = headers.map(norm);
  for (const [key, label, , alias] of KINDS[kind].fields) {
    const want = [norm(key), norm(label), ...alias];
    const i = h.findIndex((x, ix) => !used.has(ix) && want.includes(x));
    if (i >= 0) { map[key] = i; used.add(i); }
  }
  return map;
}
export const templateCsv = (kind) => {
  const k = KINDS[kind];
  return [k.fields.map(([, label]) => label), k.example];
};
