// User-supplied reference: subclass | stream | base | adult | child | subsequent.
// Nil is zero; a dash is not applicable. Keep separate streams independently selectable.
const reference = `
VISITOR, WORKING HOLIDAY & TRANSIT
601|Electronic Travel Authority|0|-|-|-
651|eVisitor|0|-|-|-
988|Maritime Crew|0|-|-|-
602|Medical Treatment - inside Australia|480|240|120|-
602|Medical Treatment - outside Australia|0|-|-|-
771|Transit|0|-|-|-
600|Visitor - Approved Destination Status|250|-|-|-
600|Visitor - Business Visitor|250|-|-|-
600|Visitor - Frequent Traveller|1845|-|-|-
600|Visitor - Sponsored Family|250|-|-|-
600|Visitor - Tourist, inside Australia|630|-|-|700
600|Visitor - Tourist, outside Australia|250|-|-|-
417|Working Holiday - First|840|-|-|-
417|Working Holiday - Second|1000|-|-|-
417|Working Holiday - Third|1000|-|-|-
462|Work and Holiday - First|840|-|-|-
462|Work and Holiday - Second|1000|-|-|-
462|Work and Holiday - Third|1000|-|-|-
STUDENT & GRADUATE
476|Skilled - Recognised Graduate|465|230|115|-
590|Student Guardian|2500|-|500|700
500|Student - All other students|2500|1530|500|700
500|Student - ELICOS sector|2050|1255|410|700
500|Student - Foreign Affairs or Defence sector|0|-|-|-
500|Student - Postgraduate research sector|2500|-|-|700
500|Student - Secondary exchange (Schools sector)|0|-|-|-
500|Student - Non-Award sector|2050|1255|410|700
485|Temporary Graduate - Post-Higher Education Work|5750|2875|1450|-
485|Temporary Graduate - Post-Vocational Education Work|5750|2875|1450|-
485|Temporary Graduate - Second Post-Higher Education Work|2265|1140|575|-
132|Business Talent - Significant Business History|7855|3930|1960|-
124|Distinguished Talent|0|-|-|-
SKILLED & EMPLOYER-SPONSORED
186|Employer Nomination Scheme - Direct Entry|6140|3070|1535|-
186|Employer Nomination Scheme - Labour Agreement|6140|3070|1535|-
186|Employer Nomination Scheme - Temporary Residence Transition|6140|3070|1535|-
858|National Innovation|6235|3120|1560|-
192|Pacific Engagement - Pacific Engagement stream|345|85|85|-
192|Pacific Engagement - Treaty stream (Tuvalu)|205|50|50|-
191|Permanent Residence (Skilled Regional) - Hong Kong stream|6135|3065|1535|-
191|Permanent Residence (Skilled Regional) - Regional Provisional stream|630|315|160|-
187|Regional Sponsored Migration Scheme - Temporary Residence Transition|6140|3070|1535|-
494|Skilled Employer Sponsored Regional - Employer Sponsored|6140|3070|1535|-
494|Skilled Employer Sponsored Regional - Labour Agreement|6140|3070|1535|-
494|Skilled Employer Sponsored Regional - Subsequent entrant|6140|3070|1535|-
189|Skilled Independent - Hong Kong stream|6135|3070|1535|-
189|Skilled Independent - Points-tested stream|6135|3070|1540|-
190|Skilled Nominated|6140|3070|1535|-
489|Skilled Regional - Extended stay pathway|545|275|135|-
489|Skilled Regional - Subsequent entry pathway|6140|3070|1535|-
887|Skilled Regional|630|315|160|-
491|Skilled Work Regional (Provisional)|6140|3070|1535|-
482|Skills in Demand - Core Skills|4015|4015|1005|700
482|Skills in Demand - Labour Agreement|4015|4015|1005|700
482|Skills in Demand - Specialist Skills|4015|4015|1005|700
408|Temporary Activity - Australian Government Endorsed Events|535|535|135|700
408|Temporary Activity - Domestic Work for Executives|535|535|135|700
408|Temporary Activity - Entertainment Activities|535|535|135|700
408|Temporary Activity - Other Social and Cultural Activity|535|535|135|700
408|Temporary Activity - Religious Work|535|535|135|700
408|Temporary Activity - Research Activities|535|535|135|700
408|Temporary Activity - Special Program|535|535|135|700
408|Temporary Activity - Sporting Activities|535|535|135|700
408|Temporary Activity - Staff Exchange Arrangements|535|535|135|700
408|Temporary Activity - Superyacht Crew|535|535|135|700
403|Temporary Work (International Relations) - Domestic Worker|470|-|-|-
403|Temporary Work (International Relations) - Foreign Government|470|470|120|-
403|Temporary Work (International Relations) - Government Agreement|470|470|120|-
403|Temporary Work (International Relations) - MATES|470|470|120|-
403|Temporary Work (International Relations) - Pacific Australia Labour Mobility|365|355|85|-
403|Temporary Work (International Relations) - Privileges and Immunities|0|-|-|-
400|Temporary Work (Short Stay Specialist)|535|535|135|-
407|Training|535|535|135|700
102|Adoption|4040|2020|1015|-
114|Aged Dependent Relative|6600|3300|1655|-
838|Aged Dependent Relative|6600|3300|1655|-
PARTNER, FAMILY & PARENT
804|Aged Parent|6600|3300|1655|-
116|Carer|2720|1365|680|-
836|Carer|2720|1365|680|-
101|Child|4040|2020|1015|-
802|Child|4040|2020|1015|-
802|Child - State Government supported|0|-|-|-
884|Contributory Aged Parent (Temporary)|6300|3145|1580|-
884|Contributory Aged Parent (Temporary) - newborn/other specified applicants|0|-|-|-
864|Contributory Aged Parent - standard charge|6300|3145|1580|-
864|Contributory Aged Parent - specified eligibility stream|555|280|135|-
864|Contributory Aged Parent - specified eligibility stream|0|-|-|-
173|Contributory Parent (Temporary)|4245|2125|1065|-
173|Contributory Parent (Temporary) - specified eligibility stream|0|-|-|-
143|Contributory Parent - specified Note 19b|555|280|135|-
143|Contributory Parent - specified Note 19c|4040|2020|1015|-
143|Contributory Parent - specified Note 19d|0|-|-|-
143|Contributory Parent - specified Note 19d2|6300|2125|1065|-
445|Dependent Child|4040|2020|1015|-
461|New Zealand Citizen Family Relationship (Temporary)|1330|675|325|-
117|Orphan Relative|2475|1235|625|-
837|Orphan Relative|2475|1235|625|-
103|Parent|6600|3300|1655|-
309/100|Partner (Provisional and Migrant)|11710|5860|2935|-
820/801|Partner|11710|5860|2935|-
820/801|Partner - application by Prospective Marriage visa holder|1955|980|485|-
820/801|Partner - ceased Prospective Marriage visa|2475|1235|625|-
820/801|Partner - Transitional visa holder|700|350|180|-
300|Prospective Marriage|11710|5860|2935|-
115|Remaining Relative|6600|3300|1655|-
835|Remaining Relative|6600|3300|1655|-
870|Sponsored Parent (Temporary)|1515|-|-|-
888|Business Innovation and Investment (Permanent) - Business Innovation|4375|2195|1090|-
888|Business Innovation and Investment (Permanent) - Entrepreneur|4375|2195|1090|-
888|Business Innovation and Investment (Permanent) - Investor|4375|2195|1090|-
BUSINESS & INVESTOR
888|Business Innovation and Investment (Permanent) - Premium Investor|4375|2195|1090|-
888|Business Innovation and Investment (Permanent) - Significant Investor|4375|2195|1090|-
188|Business Innovation and Investment (Provisional) - Business Innovation Extension|1505|760|380|-
188|Business Innovation and Investment (Provisional) - Business Innovation|12505|6250|3125|-
188|Business Innovation and Investment (Provisional) - Entrepreneur|8455|4230|2115|-
188|Business Innovation and Investment (Provisional) - Investor|12505|6250|3125|-
188|Business Innovation and Investment (Provisional) - Premium Investor|9455|4725|2365|-
188|Business Innovation and Investment (Provisional) - Significant Investor Extension|1505|760|380|-
188|Business Innovation and Investment (Provisional) - Significant Investor|18335|9170|4590|-
890|Business Owner|0|-|-|-
891|Investor|0|-|-|-
892|State or Territory Sponsored Business Owner|2890|1445|720|-
893|State or Territory Sponsored Investor|2890|1445|720|-
998|Australian Declaratory - Adult inside Australia|185|-|-|-
998|Australian Declaratory - Adult outside Australia|240|-|-|-
998|Australian Declaratory - Child inside Australia|120|-|-|-
998|Australian Declaratory - Child outside Australia|185|-|-|-
773|Border|0|-|-|-
010|Bridging visa A (BVA)|0|-|-|-
BRIDGING, RESIDENT RETURN & OTHER
020|Bridging visa B (BVB)|575|-|-|-
030|Bridging visa C (BVC)|0|-|-|-
040|Bridging visa D (BVD)|-|-|-|-
050/051|Bridging visa E (BVE)|0|-|-|-
060|Bridging visa F (BVF)|0|-|-|-
808|Confirmatory (Residence)|0|-|-|-
808|Confirmatory (Residence) - previous holder of subclass 773|0|-|-|-
995|Diplomatic (Temporary)|0|-|-|-
151|Former Resident|6005|3000|1500|-
202|Global Special Humanitarian|570|-|-|-
405|Investor Retirement|635|320|155|-
866|Protection - lodged in Australia|50|-|-|-
159|Provisional Resident Return|245|125|60|-
200/201/203/204|Refugee category visas|0|-|-|-
155/157|Resident Return|1475|-|-|-
851|Resolution of Status|0|-|-|-
410|Retirement|625|315|155|-
790|Safe Haven Enterprise - detention/not immigration cleared|0|-|-|-
790|Safe Haven Enterprise - lodged in Australia|50|-|-|-
444|Special Category|0|-|-|-
785|Temporary Protection - detention/not immigration cleared|0|-|-|-
785|Temporary Protection - lodged in Australia|50|-|-|-
`;

let category = '';
export const australiaVisaFees = reference.trim().split('\n').flatMap(line => {
  if (!line.includes('|')) { category = line; return []; }
  const [subclass, stream, ...amounts] = line.split('|');
  const [base, adult, child, subsequent] = amounts.map(value => value === '-' ? null : Number(value));
  return [{ id: `${subclass}-${stream}-${base}`, category, subclass, stream, base, adult, child, subsequent }];
});

export function calculateVisaFee({ primary, adultCount, adultFee, childCount, childFee, otherFee, subsequentFee, includeSubsequent }) {
  const amount = value => Math.max(0, Number(value) || 0);
  return amount(primary) + Math.floor(amount(adultCount)) * amount(adultFee)
    + Math.floor(amount(childCount)) * amount(childFee) + amount(otherFee)
    + (includeSubsequent ? amount(subsequentFee) : 0);
}
