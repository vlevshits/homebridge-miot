let Service, Characteristic, Accessory, HapStatusError, HAPStatus;
const BaseAccessory = require('../../base/BaseAccessory.js');
const Constants = require('../../constants/Constants.js');
const DevTypes = require('../../constants/DevTypes.js');


class DehumidifierAccessory extends BaseAccessory {
  constructor(name, device, uuid, config, api, logger) {

    Service = api.hap.Service;
    Characteristic = api.hap.Characteristic;
    Accessory = api.platformAccessory;
    HapStatusError = api.hap.HapStatusError;
    HAPStatus = api.hap.HAPStatus;

    super(name, device, uuid, config, api, logger);
  }


  /*----------========== INIT ==========----------*/

  initAccessoryObject() {
    this.fanLevelControl = this.getConfigValue('fanLevelControl', false);
    this.useAirConditionerService = this.getConfigValue('useAirConditionerService', false);

    super.initAccessoryObject();
  }


  /*----------========== ACCESSORY INFO ==========----------*/

  getAccessoryType() {
    return DevTypes.DEHUMIDIFIER;
  }


  /*----------========== INIT ACCESSORIES ==========----------*/

  initAccessories(name, uuid) {
    const category = this.useAirConditionerService
      ? this.api.hap.Categories.AIR_CONDITIONER
      : this.api.hap.Categories.AIR_DEHUMIDIFIER;
    return [new Accessory(name, uuid, category)];
  }


  /*----------========== SETUP SERVICES ==========----------*/

  setupMainAccessoryService() {
    if (this.useAirConditionerService) {
      this.setupAirConditionerAccessoryService();
      return;
    }

    this.dehumidifierService = new Service.HumidifierDehumidifier(this.getName(), 'dehumidifierService');

    this.dehumidifierService.getCharacteristic(Characteristic.Active)
      .onGet(this.getDehumidifierActiveState.bind(this))
      .onSet(this.setDehumidifierActiveState.bind(this));

    this.dehumidifierService
      .getCharacteristic(Characteristic.CurrentHumidifierDehumidifierState)
      .onGet(this.getCurrentHumidifierDehumidifierState.bind(this))
      .setProps({
        validValues: [
          Characteristic.CurrentHumidifierDehumidifierState.INACTIVE,
          Characteristic.CurrentHumidifierDehumidifierState.IDLE,
          Characteristic.CurrentHumidifierDehumidifierState.DEHUMIDIFYING,
        ],
      });

    this.dehumidifierService
      .getCharacteristic(Characteristic.TargetHumidifierDehumidifierState)
      .onGet(this.getTargetHumidifierDehumidifierState.bind(this))
      .onSet(this.setTargetHumidifierDehumidifierState.bind(this))
      .setProps({
        minValue: Characteristic.TargetHumidifierDehumidifierState.DEHUMIDIFIER,
        maxValue: Characteristic.TargetHumidifierDehumidifierState.DEHUMIDIFIER,
        validValues: [
          Characteristic.TargetHumidifierDehumidifierState.DEHUMIDIFIER
        ],
      });

    this.dehumidifierService
      .getCharacteristic(Characteristic.CurrentRelativeHumidity)
      .onGet(this.getCurrentRelativeHumidity.bind(this));

    this.dehumidifierService
      .getCharacteristic(Characteristic.RelativeHumidityDehumidifierThreshold)
      .updateValue(this.getDevice().targetHumidityMinVal())
      .onGet(this.getRelativeHumidityHumidifierThreshold.bind(this))
      .onSet(this.setRelativeHumidityHumidifierThreshold.bind(this))
      .setProps({
        minValue: this.getDevice().targetHumidityMinVal(),
        maxValue: this.getDevice().targetHumidityMaxVal(),
        minStep: this.getDevice().targetHumidityStepVal()
      });

    this.addLockPhysicalControlsCharacteristic(this.dehumidifierService);

    this.addAccessoryService(this.dehumidifierService);
  }

  setupAirConditionerAccessoryService() {
    this.airConditionerService = new Service.HeaterCooler(this.getName(), 'dehumidifierAirConditionerService');

    this.airConditionerService
      .getCharacteristic(Characteristic.Active)
      .onGet(this.getDehumidifierActiveState.bind(this))
      .onSet(this.setDehumidifierActiveState.bind(this));

    this.airConditionerService
      .getCharacteristic(Characteristic.CurrentHeaterCoolerState)
      .onGet(this.getCurrentHeaterCoolerState.bind(this));

    const validTargetStates = [];
    const modeMapping = typeof this.getDevice().getHeaterCoolerModeMapping === 'function'
      ? this.getDevice().getHeaterCoolerModeMapping()
      : { auto: null, cool: null, heat: null };
    if (modeMapping.auto !== null) validTargetStates.push(Characteristic.TargetHeaterCoolerState.AUTO);
    if (modeMapping.heat !== null) validTargetStates.push(Characteristic.TargetHeaterCoolerState.HEAT);
    if (modeMapping.cool !== null) validTargetStates.push(Characteristic.TargetHeaterCoolerState.COOL);
    if (validTargetStates.length === 0) {
      validTargetStates.push(Characteristic.TargetHeaterCoolerState.AUTO);
    }

    this.airConditionerService
      .getCharacteristic(Characteristic.TargetHeaterCoolerState)
      .onGet(this.getTargetHeaterCoolerState.bind(this))
      .onSet(this.setTargetHeaterCoolerState.bind(this))
      .setProps({ validValues: validTargetStates });

    this.airConditionerService
      .getCharacteristic(Characteristic.CurrentTemperature)
      .setProps({ minValue: 0, maxValue: 100, minStep: 1 })
      .onGet(this.getCurrentRelativeHumidity.bind(this));

    const targetHumidityProps = {
      minValue: this.getDevice().targetHumidityMinVal(),
      maxValue: this.getDevice().targetHumidityMaxVal(),
      minStep: this.getDevice().targetHumidityStepVal()
    };
    for (const charType of [Characteristic.CoolingThresholdTemperature, Characteristic.HeatingThresholdTemperature]) {
      this.airConditionerService
        .getCharacteristic(charType)
        .setProps(targetHumidityProps)
        .updateValue(targetHumidityProps.minValue)
        .onGet(this.getRelativeHumidityHumidifierThreshold.bind(this))
        .onSet(this.setAirConditionerTargetHumidity.bind(this));
    }

    this.airConditionerService
      .getCharacteristic(Characteristic.TemperatureDisplayUnits)
      .setProps({
        maxValue: Characteristic.TemperatureDisplayUnits.CELSIUS,
        validValues: [Characteristic.TemperatureDisplayUnits.CELSIUS]
      })
      .updateValue(Characteristic.TemperatureDisplayUnits.CELSIUS);

    this.addLockPhysicalControlsCharacteristic(this.airConditionerService);

    this.addAccessoryService(this.airConditionerService);
  }

  setupAdditionalAccessoryServices() {
    if (this.fanLevelControl) this.prepareFanLevelControlServices();

    super.setupAdditionalAccessoryServices(); // make sure we call super
  }


  /*----------========== CREATE ADDITIONAL SERVICES ==========----------*/


  /*----------========== HOMEBRIDGE STATE SETTERS/GETTERS ==========----------*/

  getDehumidifierActiveState() {
    if (this.hasSyncedDehumidifierState()) {
      return this.getDevice().isOn() ? Characteristic.Active.ACTIVE : Characteristic.Active.INACTIVE;
    }
    throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
  }

  setDehumidifierActiveState(state) {
    if (this.isMiotDeviceConnected()) {
      let value = state === Characteristic.Active.ACTIVE;
      this.getDevice().setOn(value);
    } else {
      throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }
  }

  getCurrentHumidifierDehumidifierState() {
    if (!this.hasSyncedDehumidifierState()) {
      throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }

    if (!this.getDevice().isOn()) {
      return Characteristic.CurrentHumidifierDehumidifierState.INACTIVE;
    }

    const reportedState = this.getDevice().getReportedDehumidifyingState();
    if (reportedState === null) {
      if (typeof this.getDevice().isDehumidifyingByHumidity === 'function') {
        return this.getDevice().isDehumidifyingByHumidity()
          ? Characteristic.CurrentHumidifierDehumidifierState.DEHUMIDIFYING
          : Characteristic.CurrentHumidifierDehumidifierState.IDLE;
      }
      return Characteristic.CurrentHumidifierDehumidifierState.IDLE;
    }

    return reportedState ? Characteristic.CurrentHumidifierDehumidifierState.DEHUMIDIFYING : Characteristic.CurrentHumidifierDehumidifierState.IDLE;
  }


  getTargetHumidifierDehumidifierState() {
    return Characteristic.TargetHumidifierDehumidifierState.DEHUMIDIFIER;
  }

  setTargetHumidifierDehumidifierState(state) {
    if (this.isMiotDeviceConnected()) {
      this.getDevice().turnOnIfNecessary(); // start dehumidifying
    } else {
      throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }
  }

  getRelativeHumidityHumidifierThreshold() {
    if (this.hasSyncedDehumidifierState()) {
      return this.getDevice().getTargetHumiditySafe();
    }
    throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
  }

  setRelativeHumidityHumidifierThreshold(hum) {
    if (this.isMiotDeviceConnected()) {
      this.getDevice().setTargetHumidity(hum);
    } else {
      throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }
  }

  getCurrentRelativeHumidity() {
    if (this.hasSyncedDehumidifierState()) {
      return this.getDevice().getRelativeHumidity();
    }
    throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
  }

  hasSyncedDehumidifierState() {
    return this.isMiotDeviceConnected() && this.getDevice().hasSyncedDehumidifierState();
  }

  getCurrentHeaterCoolerState() {
    if (!this.hasSyncedDehumidifierState()) {
      throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }

    if (!this.getDevice().isOn()) {
      return Characteristic.CurrentHeaterCoolerState.INACTIVE;
    }

    const reportedState = this.getDevice().getReportedDehumidifyingState();
    const isDehumidifying = reportedState === null
      ? (typeof this.getDevice().isDehumidifyingByHumidity === 'function' && this.getDevice().isDehumidifyingByHumidity())
      : !!reportedState;

    if (!isDehumidifying) {
      return Characteristic.CurrentHeaterCoolerState.IDLE;
    }

    const stateName = typeof this.getDevice().getHeaterCoolerStateNameForMode === 'function'
      ? this.getDevice().getHeaterCoolerStateNameForMode()
      : 'auto';
    return stateName === 'heat'
      ? Characteristic.CurrentHeaterCoolerState.HEATING
      : Characteristic.CurrentHeaterCoolerState.COOLING;
  }

  getTargetHeaterCoolerState() {
    if (!this.hasSyncedDehumidifierState()) {
      throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }

    const stateName = typeof this.getDevice().getHeaterCoolerStateNameForMode === 'function'
      ? this.getDevice().getHeaterCoolerStateNameForMode()
      : 'auto';
    if (stateName === 'heat') {
      return Characteristic.TargetHeaterCoolerState.HEAT;
    }
    if (stateName === 'cool') {
      return Characteristic.TargetHeaterCoolerState.COOL;
    }
    return Characteristic.TargetHeaterCoolerState.AUTO;
  }

  async setTargetHeaterCoolerState(state) {
    if (!this.isMiotDeviceConnected()) {
      throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }

    let stateName = 'auto';
    if (state === Characteristic.TargetHeaterCoolerState.HEAT) {
      stateName = 'heat';
    } else if (state === Characteristic.TargetHeaterCoolerState.COOL) {
      stateName = 'cool';
    }

    await this.getDevice().turnOnIfNecessary();
    const modeValue = typeof this.getDevice().getModeValueForHeaterCoolerState === 'function'
      ? this.getDevice().getModeValueForHeaterCoolerState(stateName)
      : null;
    if (modeValue !== null && modeValue !== undefined) {
      await this.getDevice().setMode(modeValue);
    }
  }

  async setAirConditionerTargetHumidity(value) {
    if (!this.isMiotDeviceConnected()) {
      throw new HapStatusError(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }

    const target = Math.round(value);
    await this.getDevice().setTargetHumidity(target);
    if (this.airConditionerService) {
      this.airConditionerService.getCharacteristic(Characteristic.CoolingThresholdTemperature).updateValue(target);
      this.airConditionerService.getCharacteristic(Characteristic.HeatingThresholdTemperature).updateValue(target);
    }
  }


  // ----- additional services


  /*----------========== STATUS ==========----------*/

  updateAccessoryStatus() {
    if (!this.hasSyncedDehumidifierState()) {
      return;
    }

    if (this.airConditionerService) {
      this.airConditionerService.getCharacteristic(Characteristic.Active).updateValue(this.getDehumidifierActiveState());
      this.airConditionerService.getCharacteristic(Characteristic.CurrentHeaterCoolerState).updateValue(this.getCurrentHeaterCoolerState());
      this.airConditionerService.getCharacteristic(Characteristic.TargetHeaterCoolerState).updateValue(this.getTargetHeaterCoolerState());
      this.airConditionerService.getCharacteristic(Characteristic.CurrentTemperature).updateValue(this.getCurrentRelativeHumidity());
      const targetHumidity = this.getRelativeHumidityHumidifierThreshold();
      this.airConditionerService.getCharacteristic(Characteristic.CoolingThresholdTemperature).updateValue(targetHumidity);
      this.airConditionerService.getCharacteristic(Characteristic.HeatingThresholdTemperature).updateValue(targetHumidity);
    }

    if (this.dehumidifierService) this.dehumidifierService.getCharacteristic(Characteristic.Active).updateValue(this.getDehumidifierActiveState());
    if (this.dehumidifierService) this.dehumidifierService.getCharacteristic(Characteristic.CurrentHumidifierDehumidifierState).updateValue(this.getCurrentHumidifierDehumidifierState());
    if (this.dehumidifierService) this.dehumidifierService.getCharacteristic(Characteristic.TargetHumidifierDehumidifierState).updateValue(this.getTargetHumidifierDehumidifierState());
    if (this.dehumidifierService) this.dehumidifierService.getCharacteristic(Characteristic.CurrentRelativeHumidity).updateValue(this.getCurrentRelativeHumidity());
    if (this.dehumidifierService) this.dehumidifierService.getCharacteristic(Characteristic.RelativeHumidityDehumidifierThreshold).updateValue(this.getRelativeHumidityHumidifierThreshold());

    super.updateAccessoryStatus();
  }


  /*----------========== MULTI-SWITCH SERVICE HELPERS ==========----------*/


  /*----------========== GETTERS ==========----------*/


  /*----------========== PROPERTY WRAPPERS ==========----------*/


  /*----------========== PROPERTY HELPERS ==========----------*/


  /*----------========== HELPERS ==========----------*/


}


module.exports = DehumidifierAccessory;
