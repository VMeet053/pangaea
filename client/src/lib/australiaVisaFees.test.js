import test from 'node:test';
import assert from 'node:assert/strict';
import { australiaVisaFees as visas, calculateVisaFee } from './australiaVisaFees.js';

const find = (subclass, stream) => visas.find(visa => visa.subclass === subclass && visa.stream === stream);

test('every reference stream has a unique ID and valid fee columns', () => {
  assert.ok(visas.length > 140);
  assert.equal(new Set(visas.map(visa => visa.id)).size, visas.length);
  for (const visa of visas) {
    for (const field of ['base', 'adult', 'child', 'subsequent']) {
      assert.ok(visa[field] === null || (Number.isInteger(visa[field]) && visa[field] >= 0));
    }
  }
});

test('same-subclass streams preserve their different reference fees', () => {
  assert.equal(find('600', 'Visitor - Tourist, inside Australia').base, 630);
  assert.equal(find('600', 'Visitor - Tourist, outside Australia').base, 250);
  assert.equal(find('500', 'Student - All other students').adult, 1530);
  assert.equal(find('500', 'Student - ELICOS sector').adult, 1255);
  assert.equal(find('189', 'Skilled Independent - Points-tested stream').child, 1540);
  assert.equal(find('189', 'Skilled Independent - Hong Kong stream').child, 1535);
  const eligibility = visas.filter(visa => visa.subclass === '864' && visa.stream.endsWith('specified eligibility stream'));
  assert.deepEqual(eligibility.map(visa => visa.base), [555, 0]);
});

test('Nil and unavailable amounts remain distinct; subclass leading zero survives', () => {
  assert.equal(find('601', 'Electronic Travel Authority').base, 0);
  assert.equal(find('601', 'Electronic Travel Authority').adult, null);
  assert.equal(find('040', 'Bridging visa D (BVD)').base, null);
  assert.equal(find('010', 'Bridging visa A (BVA)').base, 0);
  assert.equal(find('485', 'Temporary Graduate - Post-Higher Education Work').subsequent, null);
});

test('totals use applicant counts and include subsequent fees only when selected', () => {
  const visa = find('500', 'Student - All other students');
  const values = { primary: visa.base, adultCount: 2, adultFee: visa.adult,
    childCount: 1, childFee: visa.child, otherFee: 25, subsequentFee: visa.subsequent };
  assert.equal(calculateVisaFee(values), 6085);
  assert.equal(calculateVisaFee({ ...values, includeSubsequent: true }), 6785);
});
