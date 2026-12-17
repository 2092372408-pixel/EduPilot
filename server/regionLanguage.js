'use strict';

// CN, HK, MO, TW ranges extracted from sapics/ip-location-db user-country
// (PDDL, IPv4 and IPv6 CSV snapshot 2026-12-16). No remote lookup per visitor.
const regions = require('./chinese-regions.json');
const { isIP } = require('node:net');

module.exports = function regionLanguage(address) {
  const ip = address.replace(/^::ffff:(?=\d+\.)/i, '').toLowerCase();
  const family = isIP(ip);
  if (!family) return '';
  let key;
  if (family === 4) {
    if (/^(0\.|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) return '';
    key = ip.split('.').map(x => Number(x).toString(16).padStart(2,'0')).join('');
  } else {
    if (!/^[23][\da-f]{3}:/.test(ip) || ip.includes('.')) return '';
    const halves = ip.split('::').map(s => s ? s.split(':') : []);
    const [left,right=[]] = halves;
    key = [...left,...Array(8-left.length-right.length).fill('0'),...right].map(x => x.padStart(4,'0')).join('');
  }
  const ranges = regions[family];
  let low = 0, high = ranges.length/2;
  while (low < high) {
    const i = (low + high) >>> 1;
    if (key < ranges[2*i]) high = i;
    else if (key > ranges[2*i+1]) low = i+1;
    else return 'zh';
  }
  return 'en';
};
