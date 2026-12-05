'use strict';
'require view';
'require poll';
'require rpc';
'require uci';
'require ui';
'require form';

const callStatus = rpc.declare({
	object: 'luci.ax9000_leds',
	method: 'status',
	expect: { '': {} }
});

const RGB_PALETTE = [
	{ key: '0 0 1', name: '深海蓝', short: '蓝', hex: '#3b82f6', glow: 'rgba(59,130,246,0.48)' },
	{ key: '0 1 1', name: '冰晶青', short: '青', hex: '#06b6d4', glow: 'rgba(6,182,212,0.48)' },
	{ key: '0 1 0', name: '翡翠绿', short: '绿', hex: '#10b981', glow: 'rgba(16,185,129,0.48)' },
	{ key: '1 1 0', name: '琥珀黄', short: '黄', hex: '#f59e0b', glow: 'rgba(245,158,11,0.48)' },
	{ key: '1 0 0', name: '赤焰红', short: '红', hex: '#ef4444', glow: 'rgba(239,68,68,0.48)' },
	{ key: '1 0 1', name: '赛博紫', short: '紫', hex: '#a855f7', glow: 'rgba(168,85,247,0.48)' },
	{ key: '1 1 1', name: '皓月白', short: '白', hex: '#e5e7eb', glow: 'rgba(229,231,235,0.60)' },
	{ key: '0 0 0', name: '熄灭停顿', short: '灭', hex: '#4b5563', glow: 'transparent' }
];

const RGB_MAP = {};
for (const item of RGB_PALETTE) {
	RGB_MAP[item.key] = item;
}

const DEFAULT_CYCLE_SEQ = [
	'0 0 1', '0 1 1', '0 1 0', '1 1 0', '1 0 0', '1 0 1', '1 1 1'
];

const CYCLE_PRESETS = [
	{ label: '七彩虹流光', seq: ['0 0 1', '0 1 1', '0 1 0', '1 1 0', '1 0 0', '1 0 1', '1 1 1'] },
	{ label: '红·黄·蓝', seq: ['1 0 0', '1 1 0', '0 0 1'] },
	{ label: '黄·蓝·紫', seq: ['1 1 0', '0 0 1', '1 0 1'] },
	{ label: '青·蓝·紫', seq: ['0 1 1', '0 0 1', '1 0 1'] },
	{ label: '红·蓝交替', seq: ['1 0 0', '0 0 1'] },
	{ label: '青·紫呼吸(含灭拍)', seq: ['0 1 1', '0 0 0', '1 0 1', '0 0 0'] }
];

function normalizeRgbKey(raw, allowOff) {
	const parts = String(raw || '').trim().split(/\s+/);
	const r = parts[0] === '1' ? 1 : 0;
	const g = parts[1] === '1' ? 1 : 0;
	const b = parts[2] === '1' ? 1 : 0;
	const key = `${r} ${g} ${b}`;
	if (!allowOff && key === '0 0 0')
		return '0 1 1';
	return key;
}

function formatTemp(millideg) {
	if (!millideg || millideg <= 0)
		return '--';
	return (millideg / 1000).toFixed(1) + ' °C';
}

function tempColor(millideg) {
	const c = (millideg || 0) / 1000;
	if (c >= 72) return '#ef4444';
	if (c >= 60) return '#f59e0b';
	return '#10b981';
}

function describeDualLed(blueVal, yellowVal) {
	if (blueVal > 0 && yellowVal > 0)
		return { text: '蓝+黄同亮', hex: '#a855f7' };
	if (blueVal > 0)
		return { text: '蓝灯常亮', hex: '#3b82f6' };
	if (yellowVal > 0)
		return { text: '黄灯告警', hex: '#f59e0b' };
	return { text: '已熄灭', hex: '#6b7280' };
}

function formatPortMode(mode, offloaded) {
	switch (mode) {
		case 'link_txrx': return offloaded ? '硬闪' : '闪烁';
		case 'link_only': return '常亮';
		case 'txrx_only': return '收发闪';
		case 'on':        return '强亮';
		default:          return '灯关';
	}
}

// Custom single-color selector with preset chips + live R/G/B channel mixer
const CBIRgbColorValue = form.Value.extend({
	__name__: 'CBI.Ax9000RgbColor',
	allowOff: false,

	renderWidget(section_id, option_index, cfgvalue) {
		const initialVal = normalizeRgbKey(cfgvalue != null ? cfgvalue : this.default, this.allowOff);
		const hiddenWidget = new ui.Hiddenfield(initialVal, { id: this.cbid(section_id) });
		const hiddenNode = hiddenWidget.render();

		let curVal = initialVal;
		const paletteItems = this.allowOff
			? RGB_PALETTE
			: RGB_PALETTE.filter(p => p.key !== '0 0 0');

		const chipButtons = {};
		const previewDot = E('span', {
			'style': 'width:14px; height:14px; border-radius:50%; display:inline-block; border:1px solid rgba(128,128,128,0.4);'
		});
		const previewText = E('strong', { 'style': 'font-size:13px;' });

		const chkR = E('input', { 'type': 'checkbox', 'style': 'margin:0 4px 0 0; vertical-align:middle;' });
		const chkG = E('input', { 'type': 'checkbox', 'style': 'margin:0 4px 0 0; vertical-align:middle;' });
		const chkB = E('input', { 'type': 'checkbox', 'style': 'margin:0 4px 0 0; vertical-align:middle;' });
		const mixHint = E('span', { 'style': 'font-size:12px; opacity:0.72; margin-left:6px;' }, '');

		const syncUi = (nextKey, notify) => {
			curVal = normalizeRgbKey(nextKey, this.allowOff);
			const info = RGB_MAP[curVal] || RGB_MAP['0 1 1'];
			const [r, g, b] = curVal.split(' ').map(Number);

			chkR.checked = (r === 1);
			chkG.checked = (g === 1);
			chkB.checked = (b === 1);

			previewDot.style.backgroundColor = info.hex;
			previewDot.style.boxShadow = '0 0 8px ' + info.glow;
			previewText.textContent = `${info.name} (${curVal})`;

			for (const k in chipButtons) {
				const active = (k === curVal);
				chipButtons[k].style.borderColor = active ? info.hex : 'rgba(128,128,128,0.28)';
				chipButtons[k].style.background = active ? 'rgba(59,130,246,0.12)' : 'rgba(128,128,128,0.05)';
				chipButtons[k].style.fontWeight = active ? '600' : '400';
			}

			hiddenWidget.setValue(curVal);
			if (notify) {
				hiddenNode.dispatchEvent(new CustomEvent('widget-change', { bubbles: true }));
			}
		};

		const onChannelToggle = () => {
			const nr = chkR.checked ? 1 : 0;
			const ng = chkG.checked ? 1 : 0;
			const nb = chkB.checked ? 1 : 0;
			const candidate = `${nr} ${ng} ${nb}`;
			if (!this.allowOff && candidate === '0 0 0') {
				mixHint.textContent = '（至少保留一路通道开启；如需关灯请切换顶灯模式为关闭）';
				const [cr, cg, cb] = curVal.split(' ').map(Number);
				chkR.checked = (cr === 1);
				chkG.checked = (cg === 1);
				chkB.checked = (cb === 1);
				return;
			}
			mixHint.textContent = '';
			syncUi(candidate, true);
		};

		chkR.addEventListener('change', onChannelToggle);
		chkG.addEventListener('change', onChannelToggle);
		chkB.addEventListener('change', onChannelToggle);

		const chipsRow = E('div', { 'style': 'display:flex; flex-wrap:wrap; gap:6px; margin-bottom:8px;' },
			paletteItems.map(item => {
				const btn = E('button', {
					'type': 'button',
					'class': 'cbi-button',
					'style': 'display:inline-flex; align-items:center; gap:6px; padding:3px 10px; border-radius:999px; line-height:1.4; height:auto; min-height:28px;',
					'click': function(ev) {
						ev.preventDefault();
						mixHint.textContent = '';
						syncUi(item.key, true);
					}
				}, [
					E('span', {
						'style': `width:10px; height:10px; border-radius:50%; display:inline-block; background:${item.hex}; border:1px solid rgba(128,128,128,0.35);`
					}),
					E('span', {}, item.name)
				]);
				chipButtons[item.key] = btn;
				return btn;
			})
		);

		const mixerRow = E('div', {
			'style': 'display:flex; flex-wrap:wrap; align-items:center; gap:12px; padding:6px 10px; border-radius:8px; border:1px dashed rgba(128,128,128,0.28); font-size:12px;'
		}, [
			E('span', { 'style': 'opacity:0.78;' }, _('三原色通道混色：')),
			E('label', { 'style': 'cursor:pointer; display:inline-flex; align-items:center; color:#ef4444; font-weight:600; margin:0;' }, [ chkR, '红(R)' ]),
			E('label', { 'style': 'cursor:pointer; display:inline-flex; align-items:center; color:#10b981; font-weight:600; margin:0;' }, [ chkG, '绿(G)' ]),
			E('label', { 'style': 'cursor:pointer; display:inline-flex; align-items:center; color:#3b82f6; font-weight:600; margin:0;' }, [ chkB, '蓝(B)' ]),
			E('span', { 'style': 'display:inline-flex; align-items:center; gap:6px; margin-left:4px;' }, [
				_('当前：'), previewDot, previewText
			]),
			mixHint
		]);

		syncUi(initialVal, false);

		return E('div', { 'style': 'max-width:680px;' }, [
			hiddenNode,
			chipsRow,
			mixerRow
		]);
	}
});

// Custom interactive cycle sequence composer (supports presets, free ordering, duplicates, off-beats, and R/G/B mixer)
const CBIRgbSequenceValue = form.Value.extend({
	__name__: 'CBI.Ax9000RgbSequence',

	__init__(...args) {
		this.super('__init__', args);
		this._seqState = {};
	},

	cfgvalue(section_id) {
		const raw = uci.get('ax9000_leds', section_id, this.option);
		const arr = L.toArray(raw).map(v => normalizeRgbKey(v, true));
		return arr.length > 0 ? arr : DEFAULT_CYCLE_SEQ.slice();
	},

	formvalue(section_id) {
		if (Array.isArray(this._seqState[section_id]))
			return this._seqState[section_id].slice();
		return this.cfgvalue(section_id);
	},

	write(section_id, formvalue) {
		const cleanList = L.toArray(formvalue).map(v => normalizeRgbKey(v, true));
		return uci.set('ax9000_leds', section_id, this.option, cleanList);
	},

	validate(section_id) {
		const seq = this.formvalue(section_id);
		if (!Array.isArray(seq) || seq.length === 0)
			return _('轮播序列至少需要包含 1 个颜色步骤');
		if (seq.length > 32)
			return _('轮播序列最多支持 32 个步骤');
		return true;
	},

	renderWidget(section_id, option_index, cfgvalue) {
		const initialSeq = (Array.isArray(cfgvalue) && cfgvalue.length > 0)
			? cfgvalue.map(v => normalizeRgbKey(v, true))
			: DEFAULT_CYCLE_SEQ.slice();

		this._seqState[section_id] = initialSeq.slice();

		const hiddenWidget = new ui.Hiddenfield(initialSeq.join('|'), {
			id: this.cbid(section_id),
			validate: this.getValidator(section_id)
		});
		const hiddenNode = hiddenWidget.render();

		const trackBox = E('div', {
			'style': 'display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding:10px; min-height:46px; border-radius:8px; border:1px solid rgba(128,128,128,0.25); background:rgba(128,128,128,0.04); margin-bottom:8px;'
		});

		const countBadge = E('span', { 'style': 'font-size:12px; opacity:0.72;' });

		const syncSeq = (notify) => {
			const seq = this._seqState[section_id];
			trackBox.innerHTML = '';
			countBadge.textContent = `共 ${seq.length} 步循环（上限 32 步）`;

			if (seq.length === 0) {
				trackBox.appendChild(E('span', { 'style': 'font-size:12px; color:#ef4444;' },
					_('当前序列为空，请点击下方色卡或预设模板添加至少 1 个颜色步骤。')));
			} else {
				seq.forEach((key, idx) => {
					const info = RGB_MAP[key] || RGB_MAP['0 0 0'];
					const pill = E('div', {
						'style': 'display:inline-flex; align-items:center; gap:5px; padding:4px 8px; border-radius:8px; border:1px solid rgba(128,128,128,0.28); background:rgba(128,128,128,0.08); font-size:12px;'
					}, [
						E('span', { 'style': 'opacity:0.6; font-size:11px;' }, `${idx + 1}.`),
						E('span', {
							'style': `width:11px; height:11px; border-radius:50%; display:inline-block; background:${info.hex}; box-shadow:0 0 6px ${info.glow}; border:1px solid rgba(128,128,128,0.35);`
						}),
						E('strong', {}, info.short),
						idx > 0 ? E('span', {
							'title': _('前移'),
							'style': 'cursor:pointer; opacity:0.7; padding:0 2px; user-select:none;',
							'click': (ev) => {
								ev.preventDefault();
								const cur = this._seqState[section_id];
								const tmp = cur[idx - 1];
								cur[idx - 1] = cur[idx];
								cur[idx] = tmp;
								syncSeq(true);
							}
						}, '◀') : '',
						idx < seq.length - 1 ? E('span', {
							'title': _('后移'),
							'style': 'cursor:pointer; opacity:0.7; padding:0 2px; user-select:none;',
							'click': (ev) => {
								ev.preventDefault();
								const cur = this._seqState[section_id];
								const tmp = cur[idx + 1];
								cur[idx + 1] = cur[idx];
								cur[idx] = tmp;
								syncSeq(true);
							}
						}, '▶') : '',
						E('span', {
							'title': _('删除此步'),
							'style': 'cursor:pointer; color:#ef4444; font-weight:700; padding:0 2px; user-select:none;',
							'click': (ev) => {
								ev.preventDefault();
								this._seqState[section_id].splice(idx, 1);
								syncSeq(true);
							}
						}, '×')
					]);
					trackBox.appendChild(pill);
					if (idx < seq.length - 1) {
						trackBox.appendChild(E('span', { 'style': 'opacity:0.45; font-size:12px;' }, '→'));
					}
				});
			}

			hiddenWidget.setValue(seq.join('|'));
			if (notify) {
				hiddenNode.dispatchEvent(new CustomEvent('widget-change', { bubbles: true }));
			}
		};

		const appendStep = (key) => {
			if (this._seqState[section_id].length >= 32)
				return;
			this._seqState[section_id].push(normalizeRgbKey(key, true));
			syncSeq(true);
		};

		// Row 1: Quick presets
		const presetsRow = E('div', { 'style': 'display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-bottom:8px;' }, [
			E('span', { 'style': 'font-size:12px; opacity:0.75;' }, _('快捷预设：')),
			...CYCLE_PRESETS.map(p => E('button', {
				'type': 'button',
				'class': 'cbi-button',
				'style': 'padding:2px 9px; font-size:12px; height:auto; min-height:26px; border-radius:6px;',
				'click': (ev) => {
					ev.preventDefault();
					this._seqState[section_id] = p.seq.slice();
					syncSeq(true);
				}
			}, p.label)),
			E('button', {
				'type': 'button',
				'class': 'cbi-button cbi-button-reset',
				'style': 'padding:2px 9px; font-size:12px; height:auto; min-height:26px; border-radius:6px;',
				'click': (ev) => {
					ev.preventDefault();
					this._seqState[section_id] = [];
					syncSeq(true);
				}
			}, _('清空'))
		]);

		// Row 2: Add color chips
		const addRow = E('div', { 'style': 'display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-bottom:8px;' }, [
			E('span', { 'style': 'font-size:12px; opacity:0.75;' }, _('点按追加：')),
			...RGB_PALETTE.map(item => E('button', {
				'type': 'button',
				'class': 'cbi-button',
				'style': 'display:inline-flex; align-items:center; gap:5px; padding:2px 9px; font-size:12px; height:auto; min-height:26px; border-radius:999px;',
				'click': (ev) => {
					ev.preventDefault();
					appendStep(item.key);
				}
			}, [
				E('span', {
					'style': `width:9px; height:9px; border-radius:50%; display:inline-block; background:${item.hex}; border:1px solid rgba(128,128,128,0.35);`
				}),
				`+ ${item.name}`
			]))
		]);

		// Row 3: Custom R/G/B mixer to append custom mixed step
		const mixR = E('input', { 'type': 'checkbox', 'checked': true, 'style': 'margin:0 3px 0 0; vertical-align:middle;' });
		const mixG = E('input', { 'type': 'checkbox', 'checked': true, 'style': 'margin:0 3px 0 0; vertical-align:middle;' });
		const mixB = E('input', { 'type': 'checkbox', 'style': 'margin:0 3px 0 0; vertical-align:middle;' });
		const mixDot = E('span', { 'style': 'width:12px; height:12px; border-radius:50%; display:inline-block; border:1px solid rgba(128,128,128,0.4);' });
		const mixLabel = E('span', { 'style': 'font-size:12px; font-weight:600;' });

		const updateMixerPreview = () => {
			const k = `${mixR.checked ? 1 : 0} ${mixG.checked ? 1 : 0} ${mixB.checked ? 1 : 0}`;
			const info = RGB_MAP[k] || RGB_MAP['0 0 0'];
			mixDot.style.backgroundColor = info.hex;
			mixDot.style.boxShadow = '0 0 6px ' + info.glow;
			mixLabel.textContent = info.name;
			return k;
		};
		mixR.addEventListener('change', updateMixerPreview);
		mixG.addEventListener('change', updateMixerPreview);
		mixB.addEventListener('change', updateMixerPreview);
		updateMixerPreview();

		const mixerAddRow = E('div', {
			'style': 'display:flex; flex-wrap:wrap; align-items:center; gap:10px; padding:6px 10px; border-radius:8px; border:1px dashed rgba(128,128,128,0.28); font-size:12px;'
		}, [
			E('span', { 'style': 'opacity:0.78;' }, _('自定义三原色调配：')),
			E('label', { 'style': 'cursor:pointer; display:inline-flex; align-items:center; color:#ef4444; font-weight:600; margin:0;' }, [ mixR, '红(R)' ]),
			E('label', { 'style': 'cursor:pointer; display:inline-flex; align-items:center; color:#10b981; font-weight:600; margin:0;' }, [ mixG, '绿(G)' ]),
			E('label', { 'style': 'cursor:pointer; display:inline-flex; align-items:center; color:#3b82f6; font-weight:600; margin:0;' }, [ mixB, '蓝(B)' ]),
			E('span', { 'style': 'display:inline-flex; align-items:center; gap:5px;' }, [ '→', mixDot, mixLabel ]),
			E('button', {
				'type': 'button',
				'class': 'cbi-button cbi-button-add',
				'style': 'padding:2px 10px; font-size:12px; height:auto; min-height:25px; border-radius:6px;',
				'click': (ev) => {
					ev.preventDefault();
					appendStep(updateMixerPreview());
				}
			}, _('+ 加入轮播序列'))
		]);

		syncSeq(false);

		return E('div', { 'style': 'max-width:720px;' }, [
			hiddenNode,
			E('div', { 'style': 'display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;' }, [
				E('span', { 'style': 'font-size:12px; font-weight:600;' }, _('当前轮播顺序（点击 ◀ ▶ 调整顺序，点击 × 删除）：')),
				countBadge
			]),
			trackBox,
			presetsRow,
			addRow,
			mixerAddRow
		]);
	}
});

function updateStatusDom(st) {
	if (!st || typeof st !== 'object')
		return;

	const leds = st.leds || {};
	const ports = st.ports || {};
	const temps = st.temps || {};
	const fan = st.fan || {};

	// 1. Daemon & Top RGB card
	const daemonEl = document.getElementById('ax9000-daemon-state');
	if (daemonEl) {
		daemonEl.textContent = st.running ? '守护运行中' : '静态模式';
		daemonEl.style.color = st.running ? '#10b981' : '#9ca3af';
	}

	const r = leds.top_r ? 1 : 0;
	const g = leds.top_g ? 1 : 0;
	const b = leds.top_b ? 1 : 0;
	const rgbKey = `${r} ${g} ${b}`;
	const rgbInfo = RGB_MAP[rgbKey] || RGB_MAP['0 0 0'];
	const dotEl = document.getElementById('ax9000-top-dot');
	const nameEl = document.getElementById('ax9000-top-name');
	const rawEl = document.getElementById('ax9000-top-raw');
	if (dotEl) {
		dotEl.style.backgroundColor = rgbInfo.hex;
		dotEl.style.boxShadow = '0 0 10px ' + rgbInfo.glow;
	}
	if (nameEl) nameEl.textContent = `${rgbInfo.name} (${rgbKey})`;
	if (rawEl) rawEl.textContent = `通道 R:${r} G:${g} B:${b}`;

	// 2. Front Panel & WAN card
	const netInfo = describeDualLed(leds.net_b, leds.net_y);
	const sysInfo = describeDualLed(leds.sys_b, leds.sys_y);
	const netEl = document.getElementById('ax9000-panel-net');
	const sysEl = document.getElementById('ax9000-panel-sys');
	const wanEl = document.getElementById('ax9000-panel-wan');
	if (netEl) {
		netEl.textContent = netInfo.text;
		netEl.style.color = netInfo.hex;
	}
	if (sysEl) {
		sysEl.textContent = sysInfo.text;
		sysEl.style.color = sysInfo.hex;
	}
	if (wanEl) {
		if (st.wan_active) {
			wanEl.textContent = `${st.wan_active} (${st.wan_up ? '在线' : '未连接'})`;
		} else {
			wanEl.textContent = '未检测到默认 WAN 接口';
		}
	}

	// 3. Rear 5x Ethernet Ports card
	const portsBox = document.getElementById('ax9000-ports-grid');
	if (portsBox) {
		portsBox.innerHTML = '';
		for (const pk of ['wan', 'lan1', 'lan2', 'lan3', 'lan4']) {
			const p = ports[pk];
			if (!p) continue;
			const isLit = p.led_mode !== 'off' && (p.up || p.led_mode === 'on');
			const dotColor = p.led_mode === 'off'
				? '#6b7280'
				: (isLit ? '#10b981' : '#9ca3af');
			const speedStr = p.up
				? (p.speed >= 1000 ? `${(p.speed / 1000).toFixed(p.speed % 1000 ? 1 : 0)}G` : `${p.speed}M`)
				: '未插线';
			const modeStr = formatPortMode(p.led_mode, p.offloaded);

			portsBox.appendChild(E('div', {
				'style': 'display:flex; justify-content:space-between; align-items:center; font-size:12px; line-height:1.55;'
			}, [
				E('span', { 'style': 'display:inline-flex; align-items:center; gap:5px;' }, [
					E('span', {
						'style': `width:8px; height:8px; border-radius:50%; display:inline-block; background:${dotColor}; box-shadow:${isLit ? '0 0 6px rgba(16,185,129,0.5)' : 'none'};`
					}),
					E('span', { 'style': 'font-weight:500;' }, p.label)
				]),
				E('span', { 'style': 'opacity:0.85;' }, `${speedStr} · ${modeStr}`)
			]));
		}
	}

	// 4. Temperatures & Fan card
	const cpuEl = document.getElementById('ax9000-temp-cpu');
	const nssEl = document.getElementById('ax9000-temp-nss');
	const wifiEl = document.getElementById('ax9000-temp-wifi');
	if (cpuEl) {
		cpuEl.textContent = formatTemp(temps.cpu_m);
		cpuEl.style.color = tempColor(temps.cpu_m);
	}
	if (nssEl) {
		nssEl.textContent = formatTemp(temps.nss_m);
		nssEl.style.color = tempColor(temps.nss_m);
	}
	if (wifiEl) {
		wifiEl.textContent = formatTemp(temps.wifi_m);
		wifiEl.style.color = tempColor(temps.wifi_m);
	}

	const fanRpmEl = document.getElementById('ax9000-fan-rpm');
	const fanSubEl = document.getElementById('ax9000-fan-sub');
	if (fanRpmEl) {
		if (!fan.present) {
			fanRpmEl.textContent = '风扇: 未检测';
		} else if (fan.rpm > 0) {
			fanRpmEl.textContent = `风扇: ${fan.rpm} RPM (${fan.pct || 0}%)`;
		} else {
			fanRpmEl.textContent = '风扇: 0 RPM (静音待机)';
		}
	}
	if (fanSubEl) {
		fanSubEl.textContent = fan.kernel_thermal
			? '内核 Thermal 原生温控中（只读不干预）'
			: '传感器只读监控（不改写硬件 PWM）';
	}
}

let pollRegistered = false;

function addPortModeChoices(opt) {
	opt.value('link_txrx', _('连接常亮 + 收发闪烁（PHY 硬件卸载，推荐）'));
	opt.value('link_only', _('仅连接常亮，不闪烁（防墙面高频反光）'));
	opt.value('txrx_only', _('仅收发数据时闪烁'));
	opt.value('on', _('强制常亮（无论是否插线）'));
	opt.value('off', _('关闭熄灭'));
}

return view.extend({
	load() {
		return Promise.all([
			uci.load('ax9000_leds'),
			L.resolveDefault(callStatus(), {})
		]);
	},

	render(data) {
		const initialStatus = (data && data[1]) ? data[1] : {};

		const m = new form.Map(
			'ax9000_leds',
			_('小米 AX9000 全机身灯光控制中心'),
			_('一站式统一管理顶部 X 型 RGB 氛围灯、前面板状态灯与后置 5 网口 PHY 硬件灯，支持自定义混色与自由编排轮播色序，可直接替代系统默认 LED 配置页面。')
		);

		const stSec = m.section(form.TypedSection);
		stSec.anonymous = true;
		stSec.render = function() {
			const cardStyle = [
				'padding: 13px 15px',
				'border-radius: 10px',
				'border: 1px solid rgba(128,128,128,0.2)',
				'background: rgba(128,128,128,0.05)',
				'display: flex',
				'flex-direction: column',
				'gap: 5px'
			].join(';');

			const labelStyle = 'font-size: 12px; opacity: 0.72; font-weight: 600;';
			const valStyle = 'font-size: 15px; font-weight: 600; display: flex; align-items: center; gap: 8px;';
			const subStyle = 'font-size: 12px; opacity: 0.68;';

			const statusBanner = E('div', { 'class': 'cbi-section', 'style': 'margin-bottom: 12px;' }, [
				E('h3', {}, _('全机身灯光与散热实时状态')),
				E('div', {
					'style': 'display: grid; grid-template-columns: repeat(auto-fit, minmax(215px, 1fr)); gap: 12px; margin: 8px 12px 6px 12px;'
				}, [
					// Card 1: Top X-Bar LED
					E('div', { 'style': cardStyle }, [
						E('div', { 'style': 'display:flex; justify-content:space-between; align-items:center;' }, [
							E('span', { 'style': labelStyle }, _('顶部 X 型氛围灯')),
							E('span', { 'id': 'ax9000-daemon-state', 'style': 'font-size:12px; font-weight:600;' }, '...')
						]),
						E('div', { 'style': valStyle + '; margin-top:4px;' }, [
							E('span', {
								'id': 'ax9000-top-dot',
								'style': 'width:13px; height:13px; border-radius:50%; display:inline-block; border:1px solid rgba(128,128,128,0.35);'
							}),
							E('span', { 'id': 'ax9000-top-name' }, '...')
						]),
						E('div', { 'id': 'ax9000-top-raw', 'style': subStyle }, '...')
					]),

					// Card 2: Front Panel LEDs
					E('div', { 'style': cardStyle }, [
						E('div', { 'style': labelStyle }, _('前面板状态指示灯')),
						E('div', { 'style': 'font-size:13px; line-height:1.65;' }, [
							E('div', {}, [
								_('上方网络灯：'),
								E('strong', { 'id': 'ax9000-panel-net' }, '...')
							]),
							E('div', {}, [
								_('下方系统灯：'),
								E('strong', { 'id': 'ax9000-panel-sys' }, '...')
							])
						]),
						E('div', { 'id': 'ax9000-panel-wan', 'style': subStyle }, '...')
					]),

					// Card 3: Rear 5x Ethernet Ports
					E('div', { 'style': cardStyle }, [
						E('div', { 'style': labelStyle }, _('后置 5 网口与硬件灯')),
						E('div', { 'id': 'ax9000-ports-grid', 'style': 'display:flex; flex-direction:column; gap:2px;' }, '...')
					]),

					// Card 4: Core Temps & Cooling Fan
					E('div', { 'style': cardStyle }, [
						E('div', { 'style': labelStyle }, _('核心温度与风扇（只读）')),
						E('div', { 'style': 'display:flex; justify-content:space-between; font-size:12px; line-height:1.5;' }, [
							E('span', {}, 'CPU / NSS'),
							E('span', {}, [
								E('strong', { 'id': 'ax9000-temp-cpu' }, '...'),
								' / ',
								E('strong', { 'id': 'ax9000-temp-nss' }, '...')
							])
						]),
						E('div', { 'style': 'display:flex; justify-content:space-between; font-size:12px; line-height:1.5;' }, [
							E('span', {}, 'Wi-Fi 最高'),
							E('strong', { 'id': 'ax9000-temp-wifi' }, '...')
						]),
						E('div', { 'id': 'ax9000-fan-rpm', 'style': 'font-size:12px; font-weight:600; margin-top:2px;' }, '...'),
						E('div', { 'id': 'ax9000-fan-sub', 'style': 'font-size:11px; opacity:0.65;' }, '...')
					])
				])
			]);

			requestAnimationFrame(function() {
				updateStatusDom(initialStatus);
			});

			if (!pollRegistered) {
				pollRegistered = true;
				poll.add(function() {
					return L.resolveDefault(callStatus(), {}).then(updateStatusDom);
				}, 3);
			}

			return statusBanner;
		};

		const s = m.section(form.NamedSection, 'config', 'ax9000_leds');
		s.addremove = false;
		s.anonymous = true;

		s.tab('top', _('顶部 RGB 氛围灯'));
		s.tab('ports', _('后置网口硬件灯'));
		s.tab('panel', _('前面板指示灯'));
		s.tab('night', _('夜间定时免打扰'));

		let o;

		// =====================================================================
		// Tab 1: Top X-Bar RGB LEDs & Custom Color / Sequence
		// =====================================================================
		o = s.taboption('top', form.Flag, 'enabled', _('启用动态灯光守护服务'),
			_('关闭后将熄灭顶部 X 型氛围灯并停止后台轮询，后置网口硬件灯与前面板静态设置仍会生效。'));
		o.rmempty = false;
		o.default = '1';

		o = s.taboption('top', form.Value, 'interval', _('轮播与检测间隔（秒）'),
			_('控制自定义色序每步停留时间，以及温度/联网状态的检测周期（范围 1 ~ 60 秒）。'));
		o.datatype = 'range(1,60)';
		o.default = '2';
		o.rmempty = false;
		o.value('1', _('1 秒（快速流光/快闪）'));
		o.value('2', _('2 秒（默认推荐）'));
		o.value('5', _('5 秒（舒缓切换）'));
		o.value('10', _('10 秒（慢速呼吸）'));

		o = s.taboption('top', form.ListValue, 'top_mode', _('顶部 X 型氛围灯模式'));
		o.default = 'cycle';
		o.rmempty = false;
		o.value('cycle', _('自定义序列轮播（自由编排颜色组合与顺序）'));
		o.value('fixed', _('固定单色常亮（支持预设色卡与三原色混色）'));
		o.value('blink', _('单色呼吸慢闪（按设定间隔亮灭交替）'));
		o.value('temp', _('整机温度联动变色（低温 / 中温 / 高温三档可配）'));
		o.value('net', _('联网状态联动变色（在线 / 断网双色可配）'));
		o.value('off', _('关闭顶部氛围灯（仅保留网口灯/前面板灯）'));

		// Custom Cycle Sequence Builder
		o = s.taboption('top', CBIRgbSequenceValue, 'cycle_seq', _('自定义轮播色序'),
			_('可任意组合红黄蓝、黄蓝紫等专属色序，也支持插入「熄灭停顿」制作自定义呼吸闪烁灯语。'));
		o.rmempty = false;
		o.depends('top_mode', 'cycle');

		// Fixed / Blink Custom Color
		o = s.taboption('top', CBIRgbColorValue, 'top_color', _('顶灯指定颜色'),
			_('可直接点选预设色卡，或勾选红(R)/绿(G)/蓝(B)三原色通道自行调配。'));
		o.default = '0 1 1';
		o.rmempty = false;
		o.depends('top_mode', 'fixed');
		o.depends('top_mode', 'blink');

		// Temperature-linked thresholds & custom colors
		o = s.taboption('top', form.Value, 'temp_warn', _('中温切换阈值 (°C)'),
			_('当 CPU / NSS / Wi-Fi 最高温度达到该值时切入中温颜色。'));
		o.datatype = 'range(40,95)';
		o.default = '60';
		o.rmempty = false;
		o.depends('top_mode', 'temp');

		o = s.taboption('top', form.Value, 'temp_high', _('高温告警阈值 (°C)'),
			_('当整机最高温度达到该值时切入高温告警颜色。'));
		o.datatype = 'range(45,105)';
		o.default = '72';
		o.rmempty = false;
		o.depends('top_mode', 'temp');
		o.validate = function(section_id, value) {
			if (value === null || value === '')
				return _('请输入有效温度阈值');
			const warnOpt = this.map.lookupOption('temp_warn', section_id);
			const warnVal = warnOpt && warnOpt[0] ? parseInt(warnOpt[0].formvalue(section_id), 10) : 60;
			if (parseInt(value, 10) <= warnVal)
				return _('高温阈值必须大于中温阈值');
			return true;
		};

		o = s.taboption('top', CBIRgbColorValue, 'temp_color_low', _('低温正常颜色'));
		o.default = '0 1 0';
		o.rmempty = false;
		o.depends('top_mode', 'temp');

		o = s.taboption('top', CBIRgbColorValue, 'temp_color_warn', _('中温提示颜色'));
		o.default = '1 1 0';
		o.rmempty = false;
		o.depends('top_mode', 'temp');

		o = s.taboption('top', CBIRgbColorValue, 'temp_color_high', _('高温告警颜色'));
		o.default = '1 0 0';
		o.rmempty = false;
		o.depends('top_mode', 'temp');

		// Network-linked custom colors
		o = s.taboption('top', CBIRgbColorValue, 'net_top_up', _('联网正常时顶灯颜色'));
		o.default = '0 0 1';
		o.rmempty = false;
		o.depends('top_mode', 'net');

		o = s.taboption('top', CBIRgbColorValue, 'net_top_down', _('断网异常时顶灯颜色'));
		o.default = '1 0 0';
		o.rmempty = false;
		o.depends('top_mode', 'net');

		// =====================================================================
		// Tab 2: Rear 5x Ethernet PHY Port LEDs
		// =====================================================================
		o = s.taboption('ports', form.ListValue, 'ports_mode', _('后置网口灯控制策略'),
			_('底层直接驱动 QCA8075 (4×1G) 与 QCA8081 (2.5G) 硬件 PHY netdev 触发器，零 CPU 轮询开销。'));
		o.default = 'link_txrx';
		o.rmempty = false;
		o.value('link_txrx', _('全部网口：连接常亮 + 收发闪烁（PHY 硬件卸载，默认）'));
		o.value('link_only', _('全部网口：仅插线常亮、不闪烁（消除墙面频闪）'));
		o.value('txrx_only', _('全部网口：仅收发数据时闪烁'));
		o.value('off', _('全部网口：彻底关闭熄灭'));
		o.value('custom', _('按每个网口单独定制模式（分口精细控制）'));

		const portDefs = [
			['port_wan_mode', _('2.5G WAN 网口灯')],
			['port_lan1_mode', _('LAN1 网口灯')],
			['port_lan2_mode', _('LAN2 网口灯')],
			['port_lan3_mode', _('LAN3 网口灯')],
			['port_lan4_mode', _('LAN4 网口灯')]
		];
		for (const [optName, optTitle] of portDefs) {
			o = s.taboption('ports', form.ListValue, optName, optTitle);
			o.default = 'link_txrx';
			o.rmempty = false;
			addPortModeChoices(o);
			o.depends('ports_mode', 'custom');
		}

		// =====================================================================
		// Tab 3: Front Panel Status LEDs
		// =====================================================================
		o = s.taboption('panel', form.ListValue, 'net_mode', _('正面上方网络状态灯'),
			_('对应设备树 network-blue 与 network-yellow 双色指示灯。'));
		o.default = 'auto';
		o.rmempty = false;
		o.value('auto', _('随联网状态自动切换（在线蓝灯 / 断网黄灯）'));
		o.value('blue', _('常亮蓝灯'));
		o.value('yellow', _('常亮黄灯'));
		o.value('off', _('常关熄灭'));

		o = s.taboption('panel', form.Value, 'wan_iface', _('联网状态检测接口'),
			_('默认 auto 优先检测 pppoe-wan（路由器拨号），不存在时回退检测 wan（光猫拨号）；旁路由可填 br-lan。'));
		o.default = 'auto';
		o.rmempty = false;
		o.value('auto', _('自动识别（优先 pppoe-wan，回退 wan）'));
		const seenIfaces = { auto: true };
		for (const defIf of ['pppoe-wan', 'wan', 'br-lan']) {
			o.value(defIf, defIf);
			seenIfaces[defIf] = true;
		}
		if (initialStatus && Array.isArray(initialStatus.interfaces)) {
			for (const ifname of initialStatus.interfaces) {
				if (!seenIfaces[ifname]) {
					o.value(ifname, ifname);
					seenIfaces[ifname] = true;
				}
			}
		}

		o = s.taboption('panel', form.Value, 'ping_host', _('附加外网 Ping 探测地址（可选）'),
			_('留空仅判断网卡物理/拨号状态（零额外开销）；填入如 223.5.5.5 后将额外探测真实外网连通性。'));
		o.datatype = 'host';
		o.placeholder = _('留空不启用，如 223.5.5.5');
		o.rmempty = true;

		o = s.taboption('panel', form.ListValue, 'sys_mode', _('正面下方系统状态灯'),
			_('对应设备树 system-blue 指示灯；卧室场景可设为常关。'));
		o.default = 'blue';
		o.rmempty = false;
		o.value('blue', _('正常常亮蓝灯（默认）'));
		o.value('off', _('常关熄灭'));

		// =====================================================================
		// Tab 4: Night Do-Not-Disturb
		// =====================================================================
		o = s.taboption('night', form.Flag, 'night_enabled', _('启用夜间免打扰定时熄灯'),
			_('在设定时段内自动关闭顶部氛围灯，天亮到点自动恢复（需确保系统时区与 NTP 时间正常）。'));
		o.default = '0';
		o.rmempty = false;

		const startOpt = s.taboption('night', form.ListValue, 'night_start', _('开始熄灯时间'));
		startOpt.default = '23';
		startOpt.rmempty = false;
		startOpt.depends('night_enabled', '1');

		const endOpt = s.taboption('night', form.ListValue, 'night_end', _('恢复亮灯时间'));
		endOpt.default = '7';
		endOpt.rmempty = false;
		endOpt.depends('night_enabled', '1');

		for (let h = 0; h < 24; h++) {
			const label = String(h).padStart(2, '0') + ':00';
			startOpt.value(String(h), label);
			endOpt.value(String(h), label);
		}

		o = s.taboption('night', form.Flag, 'night_panel_off', _('夜间同时关闭前面板所有指示灯'),
			_('免打扰时段内同步熄灭前面板网络灯与系统灯。'));
		o.default = '0';
		o.rmempty = false;
		o.depends('night_enabled', '1');

		o = s.taboption('night', form.Flag, 'night_ports_off', _('夜间同时关闭后置 5 个网口硬件灯'),
			_('免打扰时段内自动熄灭全部后置网口绿灯（消除夜间墙面频闪反光），恢复时段自动切回 PHY 硬件闪烁。'));
		o.default = '0';
		o.rmempty = false;
		o.depends('night_enabled', '1');

		return m.render();
	}
});
