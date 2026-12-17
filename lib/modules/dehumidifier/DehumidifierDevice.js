const BaseDevice = require('../../base/BaseDevice.js');
const Constants = require('../../constants/Constants.js');
const DevTypes = require('../../constants/DevTypes.js');
const PropFormat = require('../../constants/PropFormat.js');
const PropUnit = require('../../constants/PropUnit.js');
const PropAccess = require('../../constants/PropAccess.js');


class DehumidifierDevice extends BaseDevice {
  constructor(device, name, logger) {
    super(device, name, logger);
  }


  /*----------========== LIFECYCLE ==========----------*/

  initialPropertyFetchDone() {
    super.initialPropertyFetchDone();
  }


  /*----------========== DEVICE INFO ==========----------*/

  getType() {
    return DevTypes.DEHUMIDIFIER;
  }

  getDeviceName() {
    return 'Unknown dehumidifier device';
  }


  /*----------========== CONFIG ==========----------*/

  propertiesToMonitor() {
    const properties = ['dehumidifier:on', 'dehumidifier:fault', 'dehumidifier:mode', 'dehumidifier:fan-level',
      'dehumidifier:target-humidity', 'environment:relative-humidity', 'environment:temperature', 'alarm:alarm',
      'indicator-light:on', 'physical-controls-locked:physical-controls-locked'
    ];

    const compressorStatusProp = this.compressorStatusProp();
    if (compressorStatusProp) properties.push(compressorStatusProp.getName());

    return properties;
  }


  /*----------========== VALUES ==========----------*/

  targetHumidityMinVal() {
    let targetHumRange = this.targetHumidityRange();
    if (targetHumRange.length === 3) {
      return targetHumRange[0];
    }
    return 0;
  }

  targetHumidityMaxVal() {
    let targetHumRange = this.targetHumidityRange();
    if (targetHumRange.length === 3) {
      return targetHumRange[1];
    }
    return 100;
  }

  targetHumidityStepVal() {
    let targetHumRange = this.targetHumidityRange();
    if (targetHumRange.length === 3) {
      return targetHumRange[2];
    }
    return 1;
  }


  /*----------========== PROPERTIES ==========----------*/

  //overrides
  onProp() {
    return this.getProperty('dehumidifier:on');
  }

  faultProp() {
    return this.getProperty('dehumidifier:fault');
  }

  modeProp() {
    return this.getProperty('dehumidifier:mode');
  }

  fanLevelProp() {
    return this.getProperty('dehumidifier:fan-level');
  }

  //device specific
  targetHumidityProp() {
    return this.getProperty('dehumidifier:target-humidity');
  }


  /*----------========== ACTIONS ==========----------*/


  // ----- rotation speed (mode slider fallback)

  getOrderedModeList() {
    const valueList = this.getPropertyValueList(this.modeProp());
    if (!Array.isArray(valueList) || valueList.length < 2) {
      return [];
    }

    const getModeRank = (description) => {
      const desc = String(description || '').toLowerCase();
      if (/sleep|silent|quiet|low/.test(desc)) return 10;
      if (/smart|auto|target|normal|medium/.test(desc)) return 20;
      if (/clothes|dry|continuous|strong|high|turbo/.test(desc)) return 30;
      return 25;
    };

    return valueList
      .map((item, index) => ({ item, index, rank: getModeRank(item && item.description) }))
      .sort((a, b) => a.rank - b.rank || a.index - b.index)
      .map(({ item }) => item);
  }

  supportsModeRotationSpeed() {
    return !super.supportsRotationSpeed() && this.supportsModes() && this.getOrderedModeList().length > 1;
  }

  supportsRotationSpeed() {
    return super.supportsRotationSpeed() || this.supportsModeRotationSpeed();
  }

  getRotationSpeedPercentage() {
    if (super.supportsRotationSpeed()) {
      return super.getRotationSpeedPercentage();
    }

    if (this.supportsModeRotationSpeed()) {
      if (!this.isOn()) {
        return 0;
      }
      const modes = this.getOrderedModeList();
      const currentMode = this.getMode();
      const idx = modes.findIndex((item) => item.value === currentMode);
      if (idx === -1) {
        return 0;
      }
      return Math.round(((idx + 1) * 100) / modes.length);
    }

    return 0;
  }

  async setRotationSpeedPercentage(percentage) {
    if (super.supportsRotationSpeed()) {
      return super.setRotationSpeedPercentage(percentage);
    }

    if (this.supportsModeRotationSpeed()) {
      if (!Number.isFinite(percentage) || percentage <= 0) {
        return this.setOn(false);
      }
      const modes = this.getOrderedModeList();
      const idx = Math.min(modes.length - 1, Math.max(0, Math.round((percentage * modes.length) / 100) - 1));
      if (!this.isOn()) {
        await this.setOn(true);
      }
      return this.setMode(modes[idx].value);
    }
  }


  /*----------========== FEATURES ==========----------*/

  // target humidity
  supportsTargetHumidity() {
    return !!this.targetHumidityProp();
  }

  targetHumidityRange() {
    let range = this.getPropertyValueRange(this.targetHumidityProp());
    return range;
  }

  isTargetHumiditySynced() {
    const prop = this.targetHumidityProp();
    const value = this.getPropertyValue(prop);
    return !!prop && !prop.isValueInitial && Number.isFinite(value) && prop.isValueWithinRange(value);
  }

  isRelativeHumiditySynced() {
    const prop = this.relativeHumidityProp();
    const value = this.getPropertyValue(prop);
    return !!prop && !prop.isValueInitial && Number.isFinite(value) && prop.isValueWithinRange(value);
  }

  isOnSynced() {
    const prop = this.onProp();
    return !!prop && !prop.isValueInitial;
  }

  hasSyncedDehumidifierState() {
    return this.isOnSynced() && this.isTargetHumiditySynced() && this.isRelativeHumiditySynced();
  }


  /*----------========== GETTERS ==========----------*/

  getTargetHumidity() {
    return this.getPropertyValue(this.targetHumidityProp());
  }

  getTargetHumiditySafe() {
    if (!this.isTargetHumiditySynced()) {
      return this.targetHumidityMinVal();
    }
    return this.getSafePropertyValue(this.targetHumidityProp());
  }


  /*----------========== SETTERS ==========----------*/

  async setTargetHumidity(value) {
    return this.setPropertyValue(this.targetHumidityProp(), value);
  }


  /*----------========== CONVENIENCE ==========----------*/

  compressorStatusProp() {
    return this.findPropertyByType('compressor-status');
  }

  getReportedDehumidifyingState() {
    if (!this.isOn()) {
      return false;
    }

    const compressorStatusProp = this.compressorStatusProp();
    if (!compressorStatusProp || compressorStatusProp.isValueInitial) {
      return null;
    }

    return !!this.getPropertyValue(compressorStatusProp);
  }

  isDehumidifyingByHumidity() {
    if (!this.isOn()) {
      return false;
    }

    if (this.supportsFaultReporting() && this.getFault() > 0) {
      return false;
    }

    if (this.supportsModes()) {
      const modeList = this.getPropertyValueList(this.modeProp());
      const currentMode = this.getMode();
      const modeEntry = Array.isArray(modeList) ? modeList.find((item) => item && item.value === currentMode) : null;
      if (modeEntry && /clothes|dry|continuous/i.test(String(modeEntry.description || ''))) {
        return true;
      }
    }

    if (this.isRelativeHumiditySynced() && this.isTargetHumiditySynced()) {
      return this.getRelativeHumidity() > this.getTargetHumidity();
    }

    return false;
  }

  isDehumidifying() {
    return this.getReportedDehumidifyingState() === true;
  }


  /*----------========== VALUE CONVENIENCE  ==========----------*/


  /*----------========== HELPERS ==========----------*/


}

module.exports = DehumidifierDevice;
